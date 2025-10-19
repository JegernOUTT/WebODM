// Import Cesium from the init module to ensure proper initialization
import { Cesium } from './cesium-init';
import * as mars3d from 'mars3d';

// Configure Mars3D with necessary tokens and settings
export function configureMars3D() {
    // Set Cesium Ion token if available
    const cesiumIonToken = window.CESIUM_ION_TOKEN || '';
    if (cesiumIonToken) {
        // Set the token for Cesium
        Cesium.Ion.defaultAccessToken = cesiumIonToken;
        
        // Note: mars3d.Token properties appear to be read-only in newer versions
        // The token is passed via the map configuration options instead
    }
    
    // CESIUM_BASE_URL is already set in cesium-init.js before any imports
    console.log('Mars3D configuration: Using CESIUM_BASE_URL', window.CESIUM_BASE_URL);
    
    // Ensure Cesium uses the CDN for module loading
    if (Cesium.buildModuleUrl && typeof Cesium.buildModuleUrl.setBaseUrl === 'function') {
        Cesium.buildModuleUrl.setBaseUrl(window.CESIUM_BASE_URL);
    }
    
    // Mars3D initializes itself when creating a Map instance
    // No explicit initialization needed
}

// Helper function to create terrain provider
export function createTerrainProvider(options = {}) {
    const defaultOptions = {
        type: 'cesium',
        url: Cesium.IonResource.fromAssetId(1), // Cesium World Terrain
        requestWaterMask: true,
        requestVertexNormals: true
    };
    
    return mars3d.LayerUtil.createTerrainProvider({
        ...defaultOptions,
        ...options
    });
}

// Helper function to load ODM task outputs
export function loadODMAssets(map, task) {
    const layers = [];
    
    // Load 3D tiles (textured model)
    if (task.tiles_url) {
        const tilesLayer = new mars3d.layer.TilesetLayer({
            name: `${task.name} - 3D Model`,
            url: task.tiles_url,
            maximumScreenSpaceError: 16,
            maximumMemoryUsage: 1024,
            dynamicScreenSpaceError: true,
            cullWithChildrenBounds: false,
            skipLevelOfDetail: true,
            preferLeaves: true,
            show: true,
            flyTo: true
        });
        
        map.addLayer(tilesLayer);
        layers.push(tilesLayer);
    }
    
    // Load point cloud
    if (task.pointcloud_url) {
        const pointCloudLayer = new mars3d.layer.TilesetLayer({
            name: `${task.name} - Point Cloud`,
            url: task.pointcloud_url,
            maximumScreenSpaceError: 8,
            pointSize: 2,
            show: false // Hidden by default if we have textured model
        });
        
        map.addLayer(pointCloudLayer);
        layers.push(pointCloudLayer);
    }
    
    // Load DTM (Digital Terrain Model)
    if (task.dtm_url) {
        const dtmLayer = new mars3d.layer.TerrainLayer({
            name: `${task.name} - DTM`,
            type: 'gee',
            url: task.dtm_url,
            show: true
        });
        
        map.addTerrain(dtmLayer);
        layers.push(dtmLayer);
    }
    
    // Load DSM (Digital Surface Model) as imagery
    if (task.dsm_url) {
        const dsmLayer = new mars3d.layer.ImageLayer({
            name: `${task.name} - DSM`,
            url: task.dsm_url,
            rectangle: task.bounds, // Should be [west, south, east, north]
            alpha: 0.7,
            show: false // Hidden by default
        });
        
        map.addLayer(dsmLayer);
        layers.push(dsmLayer);
    }
    
    // Load orthophoto
    if (task.orthophoto_url) {
        const orthoLayer = new mars3d.layer.ImageLayer({
            name: `${task.name} - Orthophoto`,
            url: task.orthophoto_url,
            rectangle: task.bounds,
            show: true
        });
        
        map.addLayer(orthoLayer);
        layers.push(orthoLayer);
    }
    
    return layers;
}

// Helper to convert ODM bounds to Cesium rectangle
export function odmBoundsToCesium(bounds) {
    if (!bounds) return null;
    
    // ODM bounds format: [minX, minY, maxX, maxY] in project coordinates
    // Need to convert to [west, south, east, north] in degrees
    
    return Cesium.Rectangle.fromDegrees(
        bounds[0], // west
        bounds[1], // south
        bounds[2], // east
        bounds[3]  // north
    );
}

// Export measurement data in various formats
export function exportMeasurements(measurements, format = 'geojson') {
    switch (format) {
        case 'geojson':
            return exportAsGeoJSON(measurements);
        case 'kml':
            return exportAsKML(measurements);
        case 'csv':
            return exportAsCSV(measurements);
        default:
            return JSON.stringify(measurements, null, 2);
    }
}

function exportAsGeoJSON(measurements) {
    const features = measurements.map(m => {
        const geometry = createGeometry(m);
        const properties = {
            id: m.id,
            type: m.type,
            value: m.value,
            unit: m.unit,
            timestamp: m.timestamp
        };
        
        return {
            type: 'Feature',
            geometry,
            properties
        };
    });
    
    return {
        type: 'FeatureCollection',
        features
    };
}

function createGeometry(measurement) {
    const { type, positions } = measurement;
    
    if (!positions || positions.length === 0) {
        return null;
    }
    
    const coords = positions.map(p => [p.lng, p.lat, p.alt]);
    
    switch (type) {
        case 'point':
            return {
                type: 'Point',
                coordinates: coords[0]
            };
        case 'distance':
        case 'distanceSurface':
        case 'height':
        case 'section':
            return {
                type: 'LineString',
                coordinates: coords
            };
        case 'area':
        case 'areaSurface':
        case 'volume':
            // Close the polygon if not already closed
            if (coords.length > 2 && 
                (coords[0][0] !== coords[coords.length - 1][0] || 
                 coords[0][1] !== coords[coords.length - 1][1])) {
                coords.push(coords[0]);
            }
            return {
                type: 'Polygon',
                coordinates: [coords]
            };
        case 'angle':
            return {
                type: 'LineString',
                coordinates: coords.slice(0, 3) // Only first 3 points for angle
            };
        default:
            return null;
    }
}

function exportAsCSV(measurements) {
    const headers = ['ID', 'Type', 'Value', 'Unit', 'Timestamp', 'Positions'];
    const rows = measurements.map(m => {
        const positionsStr = m.positions
            .map(p => `${p.lat},${p.lng},${p.alt}`)
            .join(';');
        
        const valueStr = typeof m.value === 'object' 
            ? JSON.stringify(m.value)
            : m.value.toString();
        
        return [
            m.id,
            m.type,
            valueStr,
            m.unit,
            m.timestamp,
            positionsStr
        ];
    });
    
    const csvContent = [
        headers.join(','),
        ...rows.map(r => r.join(','))
    ].join('\n');
    
    return csvContent;
}

function exportAsKML(measurements) {
    const kmlFeatures = measurements.map(m => {
        const coords = m.positions
            .map(p => `${p.lng},${p.lat},${p.alt}`)
            .join(' ');
        
        let geometryKML = '';
        
        switch (m.type) {
            case 'point':
                geometryKML = `
                    <Point>
                        <coordinates>${coords}</coordinates>
                    </Point>`;
                break;
            case 'distance':
            case 'distanceSurface':
            case 'height':
            case 'section':
            case 'angle':
                geometryKML = `
                    <LineString>
                        <tessellate>1</tessellate>
                        <coordinates>${coords}</coordinates>
                    </LineString>`;
                break;
            case 'area':
            case 'areaSurface':
            case 'volume':
                geometryKML = `
                    <Polygon>
                        <outerBoundaryIs>
                            <LinearRing>
                                <coordinates>${coords}</coordinates>
                            </LinearRing>
                        </outerBoundaryIs>
                    </Polygon>`;
                break;
        }
        
        const valueStr = typeof m.value === 'object' 
            ? JSON.stringify(m.value)
            : `${m.value} ${m.unit}`;
        
        return `
        <Placemark>
            <name>${m.type} #${m.id}</name>
            <description>
                Type: ${m.type}
                Value: ${valueStr}
                Timestamp: ${m.timestamp}
            </description>
            ${geometryKML}
        </Placemark>`;
    }).join('\n');
    
    return `<?xml version="1.0" encoding="UTF-8"?>
    <kml xmlns="http://www.opengis.net/kml/2.2">
        <Document>
            <name>WebODM Measurements</name>
            <description>3D Measurements exported from WebODM</description>
            ${kmlFeatures}
        </Document>
    </kml>`;
}

export default {
    configureMars3D,
    createTerrainProvider,
    loadODMAssets,
    odmBoundsToCesium,
    exportMeasurements
};
