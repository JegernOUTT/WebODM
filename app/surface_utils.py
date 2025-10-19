"""
Surface comparison and volume calculation utilities for WebODM.
Provides functions to compare surfaces (surveys and designs) and calculate cut/fill volumes.
"""

import os
import logging
import numpy as np
import rasterio
from rasterio.mask import mask
from rasterio.warp import calculate_default_transform, reproject, Resampling
from shapely.geometry import shape, mapping
from django.contrib.gis.geos import GEOSGeometry
from django.contrib.gis.gdal import GDALRaster

logger = logging.getLogger('app.logger')


def get_raster_from_surface(surface):
    """
    Get the raster file path from a Survey or Design object.
    
    :param surface: Survey or Design object
    :return: Path to the raster file (DSM/DTM/DEM)
    """
    from app.models import Survey, Design
    
    if isinstance(surface, Survey):
        surface_data = surface.get_surface_data()
        if surface_data:
            # Prefer DSM over DTM
            return surface_data.get('dsm', surface_data.get('dtm'))
    elif isinstance(surface, Design):
        surface_data = surface.get_surface_data()
        if surface_data:
            return surface_data.get('dem')
    
    return None


def ensure_same_crs_and_resolution(raster1_path, raster2_path, target_epsg=None):
    """
    Ensure two rasters have the same CRS and resolution.
    Reprojects the second raster to match the first if necessary.
    
    :param raster1_path: Path to the reference raster
    :param raster2_path: Path to the raster to reproject
    :param target_epsg: Optional target EPSG code to use
    :return: Tuple of (raster1_array, raster2_array, transform, crs)
    """
    with rasterio.open(raster1_path) as src1, rasterio.open(raster2_path) as src2:
        # Determine target CRS
        if target_epsg:
            dst_crs = rasterio.crs.CRS.from_epsg(target_epsg)
        else:
            dst_crs = src1.crs
        
        # Read first raster
        if src1.crs != dst_crs:
            # Reproject first raster
            transform1, width1, height1 = calculate_default_transform(
                src1.crs, dst_crs, src1.width, src1.height, *src1.bounds
            )
            raster1_data = np.empty((height1, width1), dtype=src1.dtypes[0])
            reproject(
                source=rasterio.band(src1, 1),
                destination=raster1_data,
                src_transform=src1.transform,
                src_crs=src1.crs,
                dst_transform=transform1,
                dst_crs=dst_crs,
                resampling=Resampling.bilinear
            )
        else:
            raster1_data = src1.read(1)
            transform1 = src1.transform
        
        # Reproject second raster to match first
        if src2.crs != dst_crs or src2.res != src1.res:
            transform2, width2, height2 = calculate_default_transform(
                src2.crs, dst_crs, src2.width, src2.height, *src2.bounds,
                dst_width=raster1_data.shape[1],
                dst_height=raster1_data.shape[0]
            )
            raster2_data = np.empty_like(raster1_data)
            reproject(
                source=rasterio.band(src2, 1),
                destination=raster2_data,
                src_transform=src2.transform,
                src_crs=src2.crs,
                dst_transform=transform1,  # Use transform1 to ensure alignment
                dst_crs=dst_crs,
                resampling=Resampling.bilinear
            )
        else:
            raster2_data = src2.read(1)
        
        return raster1_data, raster2_data, transform1, dst_crs


def clip_rasters_to_polygon(raster1_data, raster2_data, polygon_geom, transform):
    """
    Clip two raster arrays to a polygon geometry.
    
    :param raster1_data: First raster array
    :param raster2_data: Second raster array
    :param polygon_geom: Shapely polygon geometry
    :param transform: Raster transform
    :return: Tuple of (clipped_raster1, clipped_raster2, clipped_mask)
    """
    from rasterio.features import geometry_mask
    
    # Create mask from polygon
    mask_array = geometry_mask(
        [polygon_geom],
        transform=transform,
        invert=True,
        out_shape=raster1_data.shape
    )
    
    # Apply mask to both rasters
    clipped_raster1 = np.where(mask_array, raster1_data, np.nan)
    clipped_raster2 = np.where(mask_array, raster2_data, np.nan)
    
    return clipped_raster1, clipped_raster2, mask_array


def calculate_volume_difference(surface1_path, surface2_path, polygon_geom, cell_area=None):
    """
    Calculate cut and fill volumes between two surfaces within a polygon.
    
    :param surface1_path: Path to the first surface raster (reference)
    :param surface2_path: Path to the second surface raster (comparison)
    :param polygon_geom: Shapely polygon geometry defining the area of interest
    :param cell_area: Optional cell area in square meters (calculated if not provided)
    :return: Dictionary with cut_volume, fill_volume, net_volume (in cubic meters)
    """
    try:
        # Ensure rasters have the same CRS and resolution
        raster1_data, raster2_data, transform, crs = ensure_same_crs_and_resolution(
            surface1_path, surface2_path
        )
        
        # Clip rasters to polygon
        clipped1, clipped2, mask_array = clip_rasters_to_polygon(
            raster1_data, raster2_data, polygon_geom, transform
        )
        
        # Calculate cell area if not provided
        if cell_area is None:
            # Get pixel size from transform
            pixel_width = abs(transform[0])
            pixel_height = abs(transform[4])
            cell_area = pixel_width * pixel_height
            
            # Convert to square meters if CRS is in degrees
            if crs.is_geographic:
                # Approximate conversion for geographic coordinates
                # This is a rough approximation and should be improved for production
                lat = (transform[5] + transform[5] + transform[4] * raster1_data.shape[0]) / 2
                meters_per_degree_lat = 111319.5
                meters_per_degree_lon = meters_per_degree_lat * np.cos(np.radians(lat))
                cell_area = (pixel_width * meters_per_degree_lon) * (pixel_height * meters_per_degree_lat)
        
        # Calculate elevation differences
        # Positive = fill needed (surface2 is higher than surface1)
        # Negative = cut needed (surface2 is lower than surface1)
        diff = clipped2 - clipped1
        
        # Calculate volumes
        valid_mask = ~np.isnan(diff)
        
        # Cut volume (where diff < 0, meaning material needs to be removed)
        cut_mask = (diff < 0) & valid_mask
        cut_volume = np.abs(np.sum(diff[cut_mask])) * cell_area if np.any(cut_mask) else 0.0
        
        # Fill volume (where diff > 0, meaning material needs to be added)
        fill_mask = (diff > 0) & valid_mask
        fill_volume = np.sum(diff[fill_mask]) * cell_area if np.any(fill_mask) else 0.0
        
        # Net volume (positive = net fill, negative = net cut)
        net_volume = fill_volume - cut_volume
        
        return {
            'cut_volume': float(cut_volume),
            'fill_volume': float(fill_volume),
            'net_volume': float(net_volume),
            'cell_area': float(cell_area),
            'valid_cells': int(np.sum(valid_mask))
        }
        
    except Exception as e:
        logger.error(f"Error calculating volume difference: {str(e)}")
        raise


def calculate_stockpile_volume(surface_path, polygon_geom, base_method='min', base_elevation=None):
    """
    Calculate the volume of a stockpile within a polygon.
    
    :param surface_path: Path to the surface raster
    :param polygon_geom: Shapely polygon geometry defining the stockpile area
    :param base_method: Method for determining base ('min', 'mean', 'perimeter', 'custom')
    :param base_elevation: Custom base elevation (used when base_method='custom')
    :return: Dictionary with volume and statistics
    """
    try:
        with rasterio.open(surface_path) as src:
            # Get the data within the polygon
            out_image, out_transform = mask(src, [polygon_geom], crop=True)
            data = out_image[0]
            
            # Calculate cell area
            pixel_width = abs(out_transform[0])
            pixel_height = abs(out_transform[4])
            cell_area = pixel_width * pixel_height
            
            # Handle geographic CRS
            if src.crs.is_geographic:
                lat = (out_transform[5] + out_transform[5] + out_transform[4] * data.shape[0]) / 2
                meters_per_degree_lat = 111319.5
                meters_per_degree_lon = meters_per_degree_lat * np.cos(np.radians(lat))
                cell_area = (pixel_width * meters_per_degree_lon) * (pixel_height * meters_per_degree_lat)
            
            # Mask out nodata values
            valid_mask = data != src.nodata if src.nodata is not None else ~np.isnan(data)
            valid_data = data[valid_mask]
            
            if len(valid_data) == 0:
                return {'volume': 0.0, 'base_elevation': 0.0, 'max_elevation': 0.0}
            
            # Determine base elevation
            if base_method == 'min':
                base_elev = np.min(valid_data)
            elif base_method == 'mean':
                base_elev = np.mean(valid_data)
            elif base_method == 'perimeter':
                # Get elevations along the perimeter
                # This is a simplified approach - a more sophisticated method would
                # interpolate along the actual polygon boundary
                perimeter_mask = np.zeros_like(data, dtype=bool)
                perimeter_mask[0, :] = True
                perimeter_mask[-1, :] = True
                perimeter_mask[:, 0] = True
                perimeter_mask[:, -1] = True
                perimeter_elevations = data[perimeter_mask & valid_mask]
                base_elev = np.mean(perimeter_elevations) if len(perimeter_elevations) > 0 else np.min(valid_data)
            elif base_method == 'custom' and base_elevation is not None:
                base_elev = base_elevation
            else:
                base_elev = np.min(valid_data)
            
            # Calculate volume (only positive differences)
            height_diff = valid_data - base_elev
            positive_diff = height_diff[height_diff > 0]
            volume = np.sum(positive_diff) * cell_area if len(positive_diff) > 0 else 0.0
            
            return {
                'volume': float(volume),
                'base_elevation': float(base_elev),
                'max_elevation': float(np.max(valid_data)),
                'mean_elevation': float(np.mean(valid_data)),
                'cell_area': float(cell_area),
                'valid_cells': int(np.sum(valid_mask))
            }
            
    except Exception as e:
        logger.error(f"Error calculating stockpile volume: {str(e)}")
        raise


def calculate_area(polygon_geom, surface_path=None):
    """
    Calculate the 2D and optionally 3D area of a polygon.
    
    :param polygon_geom: Shapely polygon geometry
    :param surface_path: Optional path to surface raster for 3D area calculation
    :return: Dictionary with area_2d and optionally area_3d
    """
    try:
        from shapely.ops import transform
        from pyproj import Transformer
        
        # Calculate 2D area
        # If geometry is in WGS84, transform to UTM for accurate area calculation
        if hasattr(polygon_geom, 'crs'):
            crs = polygon_geom.crs
        else:
            # Assume WGS84
            crs = 'EPSG:4326'
        
        if crs == 'EPSG:4326':
            # Determine appropriate UTM zone
            centroid = polygon_geom.centroid
            utm_zone = int((centroid.x + 180) / 6) + 1
            utm_epsg = 32600 + utm_zone if centroid.y >= 0 else 32700 + utm_zone
            
            # Transform to UTM
            transformer = Transformer.from_crs(crs, f'EPSG:{utm_epsg}', always_xy=True)
            utm_polygon = transform(transformer.transform, polygon_geom)
            area_2d = utm_polygon.area
        else:
            area_2d = polygon_geom.area
        
        result = {'area_2d': float(area_2d)}
        
        # Calculate 3D area if surface is provided
        if surface_path and os.path.exists(surface_path):
            # This would require more complex calculation using the surface
            # For now, we'll leave it as a placeholder
            # In production, this would triangulate the surface within the polygon
            # and sum the areas of all triangles
            pass
        
        return result
        
    except Exception as e:
        logger.error(f"Error calculating area: {str(e)}")
        raise


def calculate_distance(line_geom, surface_path=None):
    """
    Calculate the 2D and optionally 3D distance along a line.
    
    :param line_geom: Shapely LineString geometry
    :param surface_path: Optional path to surface raster for 3D distance calculation
    :return: Dictionary with distance_2d and optionally distance_3d, elevation_profile
    """
    try:
        from shapely.ops import transform
        from pyproj import Transformer
        
        # Calculate 2D distance
        if hasattr(line_geom, 'crs'):
            crs = line_geom.crs
        else:
            crs = 'EPSG:4326'
        
        if crs == 'EPSG:4326':
            # Transform to UTM for accurate distance
            centroid = line_geom.centroid
            utm_zone = int((centroid.x + 180) / 6) + 1
            utm_epsg = 32600 + utm_zone if centroid.y >= 0 else 32700 + utm_zone
            
            transformer = Transformer.from_crs(crs, f'EPSG:{utm_epsg}', always_xy=True)
            utm_line = transform(transformer.transform, line_geom)
            distance_2d = utm_line.length
        else:
            distance_2d = line_geom.length
        
        result = {'distance_2d': float(distance_2d)}
        
        # Extract elevation profile if surface is provided
        if surface_path and os.path.exists(surface_path):
            with rasterio.open(surface_path) as src:
                # Sample points along the line
                num_samples = max(int(distance_2d), 100)  # At least 100 samples or 1 per meter
                points = [line_geom.interpolate(i / num_samples, normalized=True) for i in range(num_samples + 1)]
                
                profile = []
                cumulative_distance = 0.0
                prev_point = None
                
                for point in points:
                    # Get elevation at point
                    row, col = src.index(point.x, point.y)
                    if 0 <= row < src.height and 0 <= col < src.width:
                        elevation = src.read(1)[row, col]
                        
                        # Calculate distance from previous point
                        if prev_point:
                            if crs == 'EPSG:4326':
                                # Use UTM for distance
                                utm_prev = transformer.transform(prev_point.x, prev_point.y)
                                utm_curr = transformer.transform(point.x, point.y)
                                segment_distance = np.sqrt((utm_curr[0] - utm_prev[0])**2 + 
                                                         (utm_curr[1] - utm_prev[1])**2)
                            else:
                                segment_distance = point.distance(prev_point)
                            cumulative_distance += segment_distance
                        
                        profile.append({
                            'distance': cumulative_distance,
                            'elevation': float(elevation),
                            'x': point.x,
                            'y': point.y
                        })
                        prev_point = point
                
                result['elevation_profile'] = profile
                
                # Calculate 3D distance if we have elevation data
                if len(profile) > 1:
                    distance_3d = 0.0
                    for i in range(1, len(profile)):
                        horiz_dist = profile[i]['distance'] - profile[i-1]['distance']
                        vert_dist = profile[i]['elevation'] - profile[i-1]['elevation']
                        distance_3d += np.sqrt(horiz_dist**2 + vert_dist**2)
                    result['distance_3d'] = float(distance_3d)
        
        return result
        
    except Exception as e:
        logger.error(f"Error calculating distance: {str(e)}")
        raise
