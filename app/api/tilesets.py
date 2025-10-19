import os
import logging
from rest_framework.response import Response
from rest_framework import status, exceptions
from django.http import FileResponse, Http404
from django.core.exceptions import ObjectDoesNotExist
from app.api.tasks import TaskNestedView
from app.api.common import get_and_check_project
from worker.tasks import generate_3d_tiles

logger = logging.getLogger('app.logger')

class Generate3DTilesView(TaskNestedView):
    def post(self, request, pk=None, project_pk=None):
        """Check for 3D Tiles availability"""
        if not request.user.is_authenticated:
            return Response({'error': 'Authentication required'}, status=status.HTTP_401_UNAUTHORIZED)
        
        try:
            task = self.get_and_check_task(request, pk)
        except exceptions.NotFound:
            return Response({'error': 'Task not found'}, status=status.HTTP_404_NOT_FOUND)
        
        has_pointcloud = os.path.exists(task.assets_path('3d_tiles', 'pointcloud', 'tileset.json'))
        has_model = os.path.exists(task.assets_path('3d_tiles', 'model', 'tileset.json'))
        
        if has_pointcloud or has_model:
            return Response({'status': 'exists', 'message': '3D Tiles available'})
        else:
            return Response({
                'status': 'not_available', 
                'message': '3D Tiles not available. Please reprocess the task with --3d-tiles option.'
            })
    
    def get(self, request, pk=None, project_pk=None):
        """Check 3D Tiles status"""
        task = self.get_and_check_task(request, pk)
        
        has_pointcloud = os.path.exists(task.assets_path('3d_tiles', 'pointcloud', 'tileset.json'))
        has_model = os.path.exists(task.assets_path('3d_tiles', 'model', 'tileset.json'))
        
        return Response({
            'pointcloud': has_pointcloud,
            'model': has_model,
            'ready': has_pointcloud or has_model,
            'native': True
        })

class Serve3DTilesView(TaskNestedView):
    def options(self, request, *args, **kwargs):
        response = Response()
        response['Access-Control-Allow-Origin'] = '*'
        response['Access-Control-Allow-Methods'] = 'GET, OPTIONS, HEAD'
        response['Access-Control-Allow-Headers'] = 'Origin, X-Requested-With, Content-Type, Accept, Authorization'
        response['Access-Control-Max-Age'] = '3600'
        return response
    
    def get(self, request, pk=None, project_pk=None, tile_type=None, filename=None):
        """Serve 3D Tiles files"""
        task = self.get_and_check_task(request, pk)
        
        file_path = task.assets_path('3d_tiles', tile_type, filename)
        
        if not os.path.exists(file_path):
            raise Http404("3D Tiles not available. Please reprocess the task with --3d-tiles option.")
        
        if filename.endswith('.json'):
            content_type = 'application/json'
        elif filename.endswith('.pnts'):
            content_type = 'application/octet-stream'
        elif filename.endswith('.glb'):
            content_type = 'model/gltf-binary'
        elif filename.endswith('.gltf'):
            content_type = 'model/gltf+json'
        elif filename.endswith('.bin'):
            content_type = 'application/octet-stream'
        elif filename.endswith('.jpg') or filename.endswith('.jpeg'):
            content_type = 'image/jpeg'
        elif filename.endswith('.png'):
            content_type = 'image/png'
        else:
            content_type = 'application/octet-stream'
        
        response = FileResponse(open(file_path, 'rb'), content_type=content_type)
        
        response['Access-Control-Allow-Origin'] = '*'
        response['Access-Control-Allow-Methods'] = 'GET, OPTIONS, HEAD'
        response['Access-Control-Allow-Headers'] = 'Origin, X-Requested-With, Content-Type, Accept, Authorization'
        response['Access-Control-Max-Age'] = '3600'
        
        response['Cache-Control'] = 'public, max-age=3600'
        
        return response
