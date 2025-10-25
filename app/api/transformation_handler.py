import os
import json
import logging
import numpy as np
from django.http import JsonResponse
from django.core.exceptions import ObjectDoesNotExist, ValidationError
from rest_framework import status, exceptions
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny

from app import models
from .common import get_and_check_project

logger = logging.getLogger('app.logger')

class TransformationHandler:
    """
    Handles 3D model transformation operations for WebODM tasks.
    This class provides methods to apply coordinate transformations directly
    to 3D tiles assets, modifying the transformation matrix in tileset.json files.
    """
    
    def __init__(self, task):
        self.task = task
        self.logger = logger

    def set_absolute_transformation(self, matrix_list, tile_type='model'):
        """
        Set the absolute 4x4 transformation matrix (column-major) directly on the tileset root.
        :param matrix_list: 16-element list in column-major order
        :param tile_type: 'model' or 'pointcloud'
        :return: dict with transformation info
        """
        # Basic validation
        if not isinstance(matrix_list, (list, tuple)) or len(matrix_list) != 16:
            raise ValueError("absolute_matrix must be a 16-element list (column-major)")
        try:
            tileset_data = self.load_tileset(tile_type)
            if 'root' not in tileset_data:
                tileset_data['root'] = {}
            tileset_data['root']['transform'] = list(matrix_list)
            self.save_tileset(tileset_data, tile_type)
            self.logger.info(f"Set absolute transformation for task {self.task.id} ({tile_type})")
            return {
                'success': True,
                'task_id': str(self.task.id),
                'tile_type': tile_type,
                'matrix': list(matrix_list)
            }
        except Exception as e:
            self.logger.error(f"Failed to set absolute transformation for task {self.task.id}: {e}")
            raise e
    
    def get_tileset_path(self, tile_type='model'):
        """
        Get the path to the tileset.json file
        :param tile_type: 'model' or 'pointcloud'
        :return: path to tileset.json
        """
        if tile_type not in ['model', 'pointcloud']:
            raise ValueError("tile_type must be 'model' or 'pointcloud'")
        
        tileset_path = self.task.assets_path('3d_tiles', tile_type, 'tileset.json')
        return tileset_path
    
    def load_tileset(self, tile_type='model'):
        """
        Load tileset.json data
        :param tile_type: 'model' or 'pointcloud'
        :return: tileset data as dict
        """
        tileset_path = self.get_tileset_path(tile_type)
        
        if not os.path.exists(tileset_path):
            raise FileNotFoundError(f"Tileset not found: {tileset_path}")
        
        try:
            with open(tileset_path, 'r') as f:
                tileset_data = json.load(f)
            return tileset_data
        except json.JSONDecodeError as e:
            raise ValueError(f"Invalid JSON in tileset: {e}")
    
    def save_tileset(self, tileset_data, tile_type='model'):
        """
        Save tileset.json data
        :param tileset_data: tileset data as dict
        :param tile_type: 'model' or 'pointcloud'
        """
        tileset_path = self.get_tileset_path(tile_type)
        
        # Create backup
        backup_path = tileset_path + '.backup'
        if os.path.exists(tileset_path):
            import shutil
            shutil.copy2(tileset_path, backup_path)
        
        try:
            with open(tileset_path, 'w') as f:
                json.dump(tileset_data, f, indent=2)
            self.logger.info(f"Saved tileset transformation: {tileset_path}")
        except Exception as e:
            # Restore backup if save failed
            if os.path.exists(backup_path):
                import shutil
                shutil.copy2(backup_path, tileset_path)
            raise e
    
    def create_transformation_matrix(self, translation_x=0, translation_y=0, translation_z=0,
                                   rotation_x=0, rotation_y=0, rotation_z=0):
        """
        Create a 4x4 transformation matrix from translation and rotation parameters
        :param translation_x: Translation in X (East) in meters
        :param translation_y: Translation in Y (North) in meters  
        :param translation_z: Translation in Z (Up) in meters
        :param rotation_x: Rotation around X axis (Pitch) in degrees
        :param rotation_y: Rotation around Y axis (Roll) in degrees
        :param rotation_z: Rotation around Z axis (Yaw) in degrees
        :return: 4x4 transformation matrix as numpy array
        """
        # Convert degrees to radians
        rx = np.radians(rotation_x)
        ry = np.radians(rotation_y)
        rz = np.radians(rotation_z)
        
        # Create rotation matrices
        Rx = np.array([
            [1, 0, 0, 0],
            [0, np.cos(rx), -np.sin(rx), 0],
            [0, np.sin(rx), np.cos(rx), 0],
            [0, 0, 0, 1]
        ])
        
        Ry = np.array([
            [np.cos(ry), 0, np.sin(ry), 0],
            [0, 1, 0, 0],
            [-np.sin(ry), 0, np.cos(ry), 0],
            [0, 0, 0, 1]
        ])
        
        Rz = np.array([
            [np.cos(rz), -np.sin(rz), 0, 0],
            [np.sin(rz), np.cos(rz), 0, 0],
            [0, 0, 1, 0],
            [0, 0, 0, 1]
        ])
        
        # Create translation matrix
        T = np.array([
            [1, 0, 0, translation_x],
            [0, 1, 0, translation_y],
            [0, 0, 1, translation_z],
            [0, 0, 0, 1]
        ])
        
        # Combine transformations: T * Rz * Ry * Rx
        transform = T @ Rz @ Ry @ Rx
        
        return transform
    
    def matrix_to_list(self, matrix):
        """
        Convert numpy matrix to list format for JSON serialization
        3D Tiles uses column-major order (like OpenGL)
        """
        # Flatten in column-major order
        return matrix.T.flatten().tolist()
    
    def list_to_matrix(self, matrix_list):
        """
        Convert list format to numpy matrix
        3D Tiles uses column-major order (like OpenGL)
        """
        matrix = np.array(matrix_list).reshape(4, 4).T
        return matrix
    
    # Legacy delta-based apply_transformation removed; absolute-only API is used now.
    
    def reset_transformation(self, tile_type='model'):
        """
        Reset transformation matrix to identity
        :param tile_type: 'model' or 'pointcloud'
        :return: dict with reset info
        """
        try:
            # Load current tileset
            tileset_data = self.load_tileset(tile_type)
            
            # Remove transform from root
            if 'root' in tileset_data and 'transform' in tileset_data['root']:
                del tileset_data['root']['transform']
            
            # Save tileset
            self.save_tileset(tileset_data, tile_type)
            
            self.logger.info(f"Reset transformation for task {self.task.id} ({tile_type})")
            
            return {
                'success': True,
                'task_id': str(self.task.id),
                'tile_type': tile_type,
                'message': 'Transformation reset to identity'
            }
            
        except Exception as e:
            self.logger.error(f"Failed to reset transformation for task {self.task.id}: {e}")
            raise e
    
    def get_current_transformation(self, tile_type='model'):
        """
        Get current transformation matrix
        :param tile_type: 'model' or 'pointcloud'
        :return: dict with current transformation info
        """
        try:
            tileset_data = self.load_tileset(tile_type)
            
            root = tileset_data.get('root', {})
            current_transform = root.get('transform')
            
            if current_transform:
                matrix = self.list_to_matrix(current_transform)
                return {
                    'success': True,
                    'task_id': str(self.task.id),
                    'tile_type': tile_type,
                    'has_transform': True,
                    'matrix': current_transform,
                    'matrix_4x4': matrix.tolist()
                }
            else:
                return {
                    'success': True,
                    'task_id': str(self.task.id),
                    'tile_type': tile_type,
                    'has_transform': False,
                    'matrix': None
                }
                
        except Exception as e:
            self.logger.error(f"Failed to get transformation for task {self.task.id}: {e}")
            raise e


class TaskTransformationView(APIView):
    """
    API endpoint for applying transformations to 3D tiles
    """
    permission_classes = (AllowAny,)
    
    def get_task(self, request, project_pk, task_pk):
        """Get and validate task access"""
        get_and_check_project(request, project_pk, ('change_project',))
        try:
            task = models.Task.objects.get(pk=task_pk, project=project_pk)
        except (ObjectDoesNotExist, ValidationError):
            raise exceptions.NotFound("Task not found")
        return task
    
    def post(self, request, project_pk=None, task_pk=None):
        """
        Set absolute transformation matrix for 3D tiles
        
        Expected payload:
        {
            "absolute_matrix": [16 numbers column-major],
            "tile_type": "model"  // or "pointcloud"
        }
        """
        task = self.get_task(request, project_pk, task_pk)
        tile_type = request.data.get('tile_type', 'model')
        
        try:
            handler = TransformationHandler(task)
            abs_matrix = request.data.get('absolute_matrix', None)
            if abs_matrix is None:
                return Response({'error': 'absolute_matrix is required'}, status=status.HTTP_400_BAD_REQUEST)
            result = handler.set_absolute_transformation(abs_matrix, tile_type)
            return Response(result, status=status.HTTP_200_OK)
            
        except FileNotFoundError as e:
            return Response({'error': str(e)}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    def get(self, request, project_pk=None, task_pk=None):
        """
        Get current transformation matrix
        """
        task = self.get_task(request, project_pk, task_pk)
        tile_type = request.query_params.get('tile_type', 'model')
        
        try:
            handler = TransformationHandler(task)
            result = handler.get_current_transformation(tile_type)
            return Response(result, status=status.HTTP_200_OK)
            
        except FileNotFoundError as e:
            return Response({'error': str(e)}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    def delete(self, request, project_pk=None, task_pk=None):
        """
        Reset transformation to identity
        """
        task = self.get_task(request, project_pk, task_pk)
        tile_type = request.data.get('tile_type', 'model')
        
        try:
            handler = TransformationHandler(task)
            result = handler.reset_transformation(tile_type)
            return Response(result, status=status.HTTP_200_OK)
            
        except FileNotFoundError as e:
            return Response({'error': str(e)}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
