from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.serializers import ModelSerializer, ValidationError
from rest_framework.viewsets import ModelViewSet
from rest_framework.permissions import IsAuthenticated
from app.models import Project, Task, Survey
from app.api.tasks import TaskSerializer
from nodeodm import status_codes


class SurveySerializer(ModelSerializer):
    task = TaskSerializer(read_only=True)
    
    class Meta:
        model = Survey
        fields = '__all__'
        read_only_fields = ('created_at', 'updated_at')
    
    def validate(self, data):
        """Ensure survey belongs to the correct project"""
        if 'project' in data:
            request = self.context.get('request')
            if request and request.user:
                # Check if user has permission to add surveys to this project
                project = data['project']
                if not request.user.has_perm('app.add_task', project):
                    raise ValidationError(_("You don't have permission to add surveys to this project"))
        return data


class SurveyViewSet(ModelViewSet):
    """
    API endpoint for managing surveys within projects.
    Surveys represent specific drone flights or data collection events.
    """
    serializer_class = SurveySerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        """Filter surveys based on user permissions"""
        queryset = Survey.objects.all()
        
        # Filter by project if specified
        project_id = self.request.query_params.get('project')
        if project_id:
            queryset = queryset.filter(project_id=project_id)
        
        # Filter by user permissions
        if not self.request.user.is_superuser:
            # Only show surveys from projects the user has access to
            from guardian.shortcuts import get_objects_for_user
            allowed_projects = get_objects_for_user(
                self.request.user, 
                'app.view_project',
                klass=Project
            )
            queryset = queryset.filter(project__in=allowed_projects)
        
        return queryset.select_related('project', 'task').order_by('-date', '-created_at')
    
    def create(self, request, *args, **kwargs):
        """Create a new survey"""
        project_id = request.data.get('project')
        task_id = request.data.get('task')
        
        # Validate project access
        project = get_object_or_404(Project, pk=project_id)
        if not request.user.has_perm('app.add_task', project):
            return Response(
                {'error': _("You don't have permission to add surveys to this project")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # If task is specified, validate it
        task = None
        if task_id:
            task = get_object_or_404(Task, pk=task_id)
            if task.project != project:
                return Response(
                    {'error': _("Task does not belong to the specified project")},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Check if task is already assigned to another survey
            if hasattr(task, 'survey'):
                return Response(
                    {'error': _("Task is already assigned to another survey")},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Ensure task is completed
            if task.status != status_codes.COMPLETED:
                return Response(
                    {'error': _("Task must be completed before it can be assigned to a survey")},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Create the survey
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        survey = serializer.save()
        
        # Assign task if provided
        if task:
            survey.task = task
            survey.save()
        
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    
    @action(detail=True, methods=['post'])
    def assign_task(self, request, pk=None):
        """Assign or reassign a task to this survey"""
        survey = self.get_object()
        task_id = request.data.get('task_id')
        
        if not task_id:
            return Response(
                {'error': _("task_id is required")},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        task = get_object_or_404(Task, pk=task_id)
        
        # Validate task belongs to same project
        if task.project != survey.project:
            return Response(
                {'error': _("Task must belong to the same project as the survey")},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Check if task is already assigned to another survey
        if hasattr(task, 'survey') and task.survey != survey:
            return Response(
                {'error': _("Task is already assigned to another survey")},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Ensure task is completed
        if task.status != status_codes.COMPLETED:
            return Response(
                {'error': _("Task must be completed before it can be assigned to a survey")},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Assign the task
        survey.task = task
        survey.save()
        
        serializer = self.get_serializer(survey)
        return Response(serializer.data)
    
    @action(detail=True, methods=['post'])
    def unassign_task(self, request, pk=None):
        """Remove task assignment from this survey"""
        survey = self.get_object()
        survey.task = None
        survey.save()
        
        serializer = self.get_serializer(survey)
        return Response(serializer.data)
    
    @action(detail=True, methods=['get'])
    def surface_data(self, request, pk=None):
        """Get the surface data (DSM/DTM) for this survey"""
        survey = self.get_object()
        surface_data = survey.get_surface_data()
        
        if not surface_data:
            return Response(
                {'error': _("No surface data available for this survey")},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Convert file paths to relative paths for security
        if 'dsm' in surface_data:
            surface_data['dsm'] = surface_data['dsm'].replace(settings.MEDIA_ROOT, '')
        if 'dtm' in surface_data:
            surface_data['dtm'] = surface_data['dtm'].replace(settings.MEDIA_ROOT, '')
        
        return Response(surface_data)
    
    @action(detail=False, methods=['get'])
    def by_project(self, request):
        """Get all surveys for a specific project"""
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
        
        surveys = Survey.objects.filter(project=project).order_by('-date', '-created_at')
        serializer = self.get_serializer(surveys, many=True)
        return Response(serializer.data)
    
    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        """Create a duplicate of this survey"""
        survey = self.get_object()
        
        # Check permissions
        if not request.user.has_perm('app.add_task', survey.project):
            return Response(
                {'error': _("You don't have permission to add surveys to this project")},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Duplicate the survey
        new_survey = survey.duplicate()
        serializer = self.get_serializer(new_survey)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
