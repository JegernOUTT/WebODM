import os
from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.serializers import ModelSerializer, ValidationError, FileField
from rest_framework.viewsets import ModelViewSet
from rest_framework.permissions import IsAuthenticated
from app.models import Project, Design


class DesignSerializer(ModelSerializer):
    class Meta:
        model = Design
        fields = '__all__'
        read_only_fields = ('uploaded_at', 'file_path', 'file_format', 'epsg', 'extent')
    
    def validate(self, data):
        """Ensure design belongs to the correct project"""
        if 'project' in data:
            request = self.context.get('request')
            if request and request.user:
                # Check if user has permission to add designs to this project
                project = data['project']
                if not request.user.has_perm('app.change_project', project):
                    raise ValidationError(_("You don't have permission to add designs to this project"))
        return data


class DesignUploadSerializer(ModelSerializer):
    """Serializer for uploading design files"""
    file = FileField(write_only=True, required=True)
    
    class Meta:
        model = Design
        fields = ('project', 'name', 'description', 'version', 'active', 'metadata', 'file')
        

class DesignViewSet(ModelViewSet):
    """
    API endpoint for managing design surfaces within projects.
    Designs represent planned grades, CAD models, or reference surfaces.
    """
    serializer_class = DesignSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = (MultiPartParser, FormParser)
    
    def get_queryset(self):
        """Filter designs based on user permissions"""
        queryset = Design.objects.all()
        
        # Filter by project if specified
        project_id = self.request.query_params.get('project')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        
        # Filter by active status if specified
        active_only = self.request.query_params.get('active_only')
        if active_only and active_only.lower() == 'true':
            queryset = queryset.filter(active=True)
        
        # Filter by user permissions
        if not self.request.user.is_superuser:
            # Only show designs from projects the user has access to
            from guardian.shortcuts import get_objects_for_user
            allowed_projects = get_objects_for_user(
                self.request.user, 
                'app.view_project',
                klass=Project
            )
            queryset = queryset.filter(project__in=allowed_projects)
        
        return queryset.select_related('project').order_by('-active', '-uploaded_at')
    
    def create(self, request, *args, **kwargs):
        """Upload a new design file"""
        serializer = DesignUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        project_id = serializer.validated_data.get('project').id
        project = get_object_or_404(Project, pk=project_id)
        
        # Check permissions
        if not request.user.has_perm('app.change_project', project):
            return Response(
                {'error': _("You don't have permission to add designs to this project")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Get the uploaded file
        uploaded_file = serializer.validated_data.pop('file')
        
        # Create the design object
        design = Design(**serializer.validated_data)
        design.process_uploaded_file(uploaded_file)
        design.save()
        
        # Return the created design
        response_serializer = self.get_serializer(design)
        return Response(response_serializer.data, status=status.HTTP_201_CREATED)
    
    @action(detail=True, methods=['post'])
    def set_active(self, request, pk=None):
        """Set this design as the active baseline for the project"""
        design = self.get_object()
        
        # Check permissions
        if not request.user.has_perm('app.change_project', design.project):
            return Response(
                {'error': _("You don't have permission to modify this design")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Set as active (this will deactivate other designs in the save method)
        design.active = True
        design.save()
        
        serializer = self.get_serializer(design)
        return Response(serializer.data)
    
    @action(detail=True, methods=['post'])
    def deactivate(self, request, pk=None):
        """Deactivate this design"""
        design = self.get_object()
        
        # Check permissions
        if not request.user.has_perm('app.change_project', design.project):
            return Response(
                {'error': _("You don't have permission to modify this design")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        design.active = False
        design.save()
        
        serializer = self.get_serializer(design)
        return Response(serializer.data)
    
    @action(detail=True, methods=['get'])
    def surface_data(self, request, pk=None):
        """Get the surface data for this design"""
        design = self.get_object()
        surface_data = design.get_surface_data()
        
        if not surface_data:
            return Response(
                {'error': _("Design surface file not found")},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Convert file paths to relative paths for security
        if 'dem' in surface_data:
            surface_data['dem'] = surface_data['dem'].replace(settings.MEDIA_ROOT, '')
        
        return Response(surface_data)
    
    @action(detail=False, methods=['get'])
    def by_project(self, request):
        """Get all designs for a specific project"""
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
        
        designs = Design.objects.filter(project=project).order_by('-active', '-uploaded_at')
        serializer = self.get_serializer(designs, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get the active design for a specific project"""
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
        
        design = Design.objects.filter(project=project, active=True).first()
        if not design:
            return Response(
                {'message': _("No active design for this project")},
                status=status.HTTP_404_NOT_FOUND
            )
        
        serializer = self.get_serializer(design)
        return Response(serializer.data)
    
    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        """Create a duplicate of this design"""
        design = self.get_object()
        
        # Check permissions
        if not request.user.has_perm('app.change_project', design.project):
            return Response(
                {'error': _("You don't have permission to duplicate this design")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Duplicate the design
        new_design = design.duplicate()
        serializer = self.get_serializer(new_design)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    
    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        """Download the design file"""
        from django.http import FileResponse
        
        design = self.get_object()
        
        # Check permissions
        if not request.user.has_perm('app.view_project', design.project):
            return Response(
                {'error': _("You don't have permission to download this design")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        file_path = design.get_full_path()
        if not os.path.exists(file_path):
            return Response(
                {'error': _("Design file not found")},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Return file as download
        response = FileResponse(
            open(file_path, 'rb'),
            content_type='application/octet-stream'
        )
        response['Content-Disposition'] = f'attachment; filename="{os.path.basename(file_path)}"'
        return response
