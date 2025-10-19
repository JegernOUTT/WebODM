import json
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from django.contrib.gis.geos import GEOSGeometry
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.serializers import ModelSerializer, ValidationError, JSONField, CharField
from rest_framework.viewsets import ModelViewSet
from rest_framework.permissions import IsAuthenticated
from shapely.geometry import shape
from app.models import Project, Survey, Design, Measurement, MeasurementType, SurfaceType
from app.surface_utils import (
    calculate_volume_difference,
    calculate_stockpile_volume,
    calculate_area,
    calculate_distance,
    get_raster_from_surface
)


class MeasurementSerializer(ModelSerializer):
    geometry = JSONField()  # Accept GeoJSON
    
    class Meta:
        model = Measurement
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at', 'created_by')
    
    def validate_geometry(self, value):
        """Validate and convert GeoJSON to GEOS geometry"""
        try:
            # If it's a string, parse it as JSON
            if isinstance(value, str):
                value = json.loads(value)
            
            # Create GEOS geometry from GeoJSON
            geom = GEOSGeometry(json.dumps(value))
            
            # Validate geometry type based on measurement type
            measurement_type = self.initial_data.get('measurement_type')
            if measurement_type:
                if measurement_type in [MeasurementType.DISTANCE.value, MeasurementType.ELEVATION_PROFILE.value]:
                    if geom.geom_type != 'LineString' and geom.geom_type != 'MultiLineString':
                        raise ValidationError(_("Distance and elevation profile measurements require a line geometry"))
                elif measurement_type in [MeasurementType.AREA.value, MeasurementType.VOLUME.value, 
                                        MeasurementType.CUT_FILL.value, MeasurementType.STOCKPILE.value]:
                    if geom.geom_type != 'Polygon' and geom.geom_type != 'MultiPolygon':
                        raise ValidationError(_("Area and volume measurements require a polygon geometry"))
                elif measurement_type == MeasurementType.POINT_ELEVATION.value:
                    if geom.geom_type != 'Point':
                        raise ValidationError(_("Point elevation measurements require a point geometry"))
            
            return geom
        except Exception as e:
            raise ValidationError(f"Invalid geometry: {str(e)}")
    
    def validate(self, data):
        """Validate measurement data"""
        # Ensure measurement belongs to the correct project
        if 'project' in data:
            request = self.context.get('request')
            if request and request.user:
                # Check if user has permission to add measurements to this project
                project = data['project']
                if not request.user.has_perm('app.change_project', project):
                    raise ValidationError(_("You don't have permission to add measurements to this project"))
        
        # Validate surface references
        measurement_type = data.get('measurement_type')
        if measurement_type in [MeasurementType.CUT_FILL.value, MeasurementType.VOLUME.value]:
            # These types may need surface references
            from_surface_type = data.get('from_surface_type')
            to_surface_type = data.get('to_surface_type')
            
            if from_surface_type == SurfaceType.SURVEY.value and not data.get('from_survey'):
                raise ValidationError(_("from_survey is required when from_surface_type is 'survey'"))
            if from_surface_type == SurfaceType.DESIGN.value and not data.get('from_design'):
                raise ValidationError(_("from_design is required when from_surface_type is 'design'"))
            
            if to_surface_type == SurfaceType.SURVEY.value and not data.get('to_survey'):
                raise ValidationError(_("to_survey is required when to_surface_type is 'survey'"))
            if to_surface_type == SurfaceType.DESIGN.value and not data.get('to_design'):
                raise ValidationError(_("to_design is required when to_surface_type is 'design'"))
        
        return data
    
    def to_representation(self, instance):
        """Convert geometry to GeoJSON for output"""
        ret = super().to_representation(instance)
        if instance.geometry:
            ret['geometry'] = json.loads(instance.geometry.geojson)
        return ret


class MeasurementCalculateSerializer(ModelSerializer):
    """Serializer for creating and calculating measurements in one step"""
    geometry = JSONField()
    calculate = CharField(default='true', required=False)
    
    class Meta:
        model = Measurement
        fields = ('project', 'name', 'description', 'measurement_type', 'geometry',
                 'from_surface_type', 'from_survey', 'from_design',
                 'to_surface_type', 'to_survey', 'to_design',
                 'base_elevation', 'calculation_parameters', 'calculate')


class MeasurementViewSet(ModelViewSet):
    """
    API endpoint for managing measurements within projects.
    Measurements are persistent calculations like volumes, areas, and distances.
    """
    serializer_class = MeasurementSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        """Filter measurements based on user permissions"""
        queryset = Measurement.objects.all()
        
        # Filter by project if specified
        project_id = self.request.query_params.get('project')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        
        # Filter by measurement type if specified
        measurement_type = self.request.query_params.get('type')
        if measurement_type:
            queryset = queryset.filter(measurement_type=measurement_type)
        
        # Filter by user permissions
        if not self.request.user.is_superuser:
            # Only show measurements from projects the user has access to
            from guardian.shortcuts import get_objects_for_user
            allowed_projects = get_objects_for_user(
                self.request.user, 
                'app.view_project',
                klass=Project
            )
            queryset = queryset.filter(project__in=allowed_projects)
        
        return queryset.select_related(
            'project', 'from_survey', 'from_design', 
            'to_survey', 'to_design', 'created_by'
        ).order_by('-created_at')
    
    def create(self, request, *args, **kwargs):
        """Create a new measurement and optionally calculate it"""
        calc_serializer = MeasurementCalculateSerializer(data=request.data, context={'request': request})
        calc_serializer.is_valid(raise_exception=True)
        
        # Extract the calculate flag
        calculate_flag = calc_serializer.validated_data.pop('calculate', 'true')
        should_calculate = calculate_flag.lower() == 'true'
        
        # Create the measurement
        serializer = self.get_serializer(data=calc_serializer.validated_data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        
        # Set the created_by field
        measurement = serializer.save(created_by=request.user)
        
        # Calculate if requested
        if should_calculate:
            try:
                measurement = self._calculate_measurement(measurement)
                measurement.save()
            except Exception as e:
                # If calculation fails, still return the measurement but with an error message
                return Response({
                    'measurement': MeasurementSerializer(measurement).data,
                    'error': f"Measurement created but calculation failed: {str(e)}"
                }, status=status.HTTP_201_CREATED)
        
        return Response(MeasurementSerializer(measurement).data, status=status.HTTP_201_CREATED)
    
    def _calculate_measurement(self, measurement):
        """Calculate measurement values based on type and surfaces"""
        measurement_type = measurement.measurement_type
        geometry = measurement.geometry
        
        # Convert GEOS geometry to Shapely for calculations
        shapely_geom = shape(json.loads(geometry.geojson))
        
        if measurement_type == MeasurementType.DISTANCE.value:
            # Calculate distance
            surface = None
            if measurement.from_survey:
                surface = get_raster_from_surface(measurement.from_survey)
            elif measurement.from_design:
                surface = get_raster_from_surface(measurement.from_design)
            
            result = calculate_distance(shapely_geom, surface)
            measurement.length = result.get('distance_2d', 0)
            if 'distance_3d' in result:
                measurement.calculation_parameters['distance_3d'] = result['distance_3d']
            if 'elevation_profile' in result:
                measurement.elevation_profile = result['elevation_profile']
        
        elif measurement_type == MeasurementType.AREA.value:
            # Calculate area
            surface = None
            if measurement.from_survey:
                surface = get_raster_from_surface(measurement.from_survey)
            elif measurement.from_design:
                surface = get_raster_from_surface(measurement.from_design)
            
            result = calculate_area(shapely_geom, surface)
            measurement.area_2d = result.get('area_2d', 0)
            if 'area_3d' in result:
                measurement.area_3d = result['area_3d']
        
        elif measurement_type in [MeasurementType.VOLUME.value, MeasurementType.CUT_FILL.value]:
            # Calculate volume difference between two surfaces
            from_surface_path = None
            to_surface_path = None
            
            # Get from surface
            if measurement.from_surface_type == SurfaceType.SURVEY.value and measurement.from_survey:
                from_surface_path = get_raster_from_surface(measurement.from_survey)
            elif measurement.from_surface_type == SurfaceType.DESIGN.value and measurement.from_design:
                from_surface_path = get_raster_from_surface(measurement.from_design)
            
            # Get to surface
            if measurement.to_surface_type == SurfaceType.SURVEY.value and measurement.to_survey:
                to_surface_path = get_raster_from_surface(measurement.to_survey)
            elif measurement.to_surface_type == SurfaceType.DESIGN.value and measurement.to_design:
                to_surface_path = get_raster_from_surface(measurement.to_design)
            
            if from_surface_path and to_surface_path:
                result = calculate_volume_difference(
                    from_surface_path, 
                    to_surface_path,
                    shapely_geom
                )
                measurement.cut_volume = result.get('cut_volume', 0)
                measurement.fill_volume = result.get('fill_volume', 0)
                measurement.net_volume = result.get('net_volume', 0)
                measurement.volume = abs(measurement.net_volume)
                
                # Store calculation parameters
                measurement.calculation_parameters.update({
                    'cell_area': result.get('cell_area'),
                    'valid_cells': result.get('valid_cells')
                })
        
        elif measurement_type == MeasurementType.STOCKPILE.value:
            # Calculate stockpile volume
            surface_path = None
            if measurement.from_survey:
                surface_path = get_raster_from_surface(measurement.from_survey)
            elif measurement.from_design:
                surface_path = get_raster_from_surface(measurement.from_design)
            
            if surface_path:
                base_method = measurement.calculation_parameters.get('base_method', 'min')
                result = calculate_stockpile_volume(
                    surface_path,
                    shapely_geom,
                    base_method=base_method,
                    base_elevation=measurement.base_elevation
                )
                measurement.volume = result.get('volume', 0)
                measurement.base_elevation = result.get('base_elevation')
                
                # Store additional parameters
                measurement.calculation_parameters.update({
                    'base_method': base_method,
                    'max_elevation': result.get('max_elevation'),
                    'mean_elevation': result.get('mean_elevation'),
                    'cell_area': result.get('cell_area'),
                    'valid_cells': result.get('valid_cells')
                })
        
        return measurement
    
    @action(detail=True, methods=['post'])
    def recalculate(self, request, pk=None):
        """Recalculate the measurement values"""
        measurement = self.get_object()
        
        # Check permissions
        if not request.user.has_perm('app.change_project', measurement.project):
            return Response(
                {'error': _("You don't have permission to modify this measurement")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        try:
            measurement = self._calculate_measurement(measurement)
            measurement.save()
            serializer = self.get_serializer(measurement)
            return Response(serializer.data)
        except Exception as e:
            return Response(
                {'error': f"Calculation failed: {str(e)}"},
                status=status.HTTP_400_BAD_REQUEST
            )
    
    @action(detail=False, methods=['post'])
    def batch_calculate(self, request):
        """Create and calculate multiple measurements in batch"""
        measurements_data = request.data.get('measurements', [])
        if not measurements_data:
            return Response(
                {'error': _("No measurements provided")},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        results = []
        errors = []
        
        for idx, measurement_data in enumerate(measurements_data):
            try:
                # Create and calculate each measurement
                calc_serializer = MeasurementCalculateSerializer(
                    data=measurement_data, 
                    context={'request': request}
                )
                calc_serializer.is_valid(raise_exception=True)
                
                # Extract the calculate flag
                calculate_flag = calc_serializer.validated_data.pop('calculate', 'true')
                should_calculate = calculate_flag.lower() == 'true'
                
                # Create the measurement
                serializer = self.get_serializer(
                    data=calc_serializer.validated_data,
                    context={'request': request}
                )
                serializer.is_valid(raise_exception=True)
                measurement = serializer.save(created_by=request.user)
                
                # Calculate if requested
                if should_calculate:
                    measurement = self._calculate_measurement(measurement)
                    measurement.save()
                
                results.append(MeasurementSerializer(measurement).data)
            except Exception as e:
                errors.append({
                    'index': idx,
                    'error': str(e),
                    'data': measurement_data
                })
        
        return Response({
            'success': results,
            'errors': errors
        }, status=status.HTTP_201_CREATED)
    
    @action(detail=False, methods=['get'])
    def by_project(self, request):
        """Get all measurements for a specific project"""
        project_id = request.query_params.get('project_id')
        if not project_id:
            return Response(
                {'error': _("project_id parameter is required")},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        project = get_object_or_404(Project, pk=project_id)
        
        # Check permissions
        if not request.user.has_perm('app.view_project', project):
            return Response(
                {'error': _("You don't have permission to view this project")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        measurements = Measurement.objects.filter(project=project).order_by('-created_at')
        
        # Filter by type if specified
        measurement_type = request.query_params.get('type')
        if measurement_type:
            measurements = measurements.filter(measurement_type=measurement_type)
        
        serializer = self.get_serializer(measurements, many=True)
        return Response(serializer.data)
    
    @action(detail=True, methods=['get'])
    def export_geojson(self, request, pk=None):
        """Export measurement as GeoJSON feature"""
        measurement = self.get_object()
        return Response(measurement.to_geojson())
    
    @action(detail=False, methods=['get'])
    def export_project_geojson(self, request):
        """Export all project measurements as GeoJSON FeatureCollection"""
        project_id = request.query_params.get('project_id')
        if not project_id:
            return Response(
                {'error': _("project_id parameter is required")},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        project = get_object_or_404(Project, pk=project_id)
        
        # Check permissions
        if not request.user.has_perm('app.view_project', project):
            return Response(
                {'error': _("You don't have permission to view this project")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        measurements = Measurement.objects.filter(project=project)
        features = [m.to_geojson() for m in measurements]
        
        feature_collection = {
            'type': 'FeatureCollection',
            'features': features
        }
        
        return Response(feature_collection)
    
    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        """Create a duplicate of this measurement"""
        measurement = self.get_object()
        
        # Check permissions
        if not request.user.has_perm('app.change_project', measurement.project):
            return Response(
                {'error': _("You don't have permission to duplicate this measurement")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Duplicate the measurement
        new_measurement = measurement.duplicate()
        new_measurement.created_by = request.user
        new_measurement.save()
        
        serializer = self.get_serializer(new_measurement)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
