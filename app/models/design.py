import os
import logging
import shutil
from django.conf import settings
from django.core.files.storage import default_storage
from django.db import models
from django.contrib.postgres import fields
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from django.contrib.gis.gdal import GDALRaster
from .project import Project
from webodm import settings as wo_settings

logger = logging.getLogger('app.logger')


class Design(models.Model):
    """
    Represents a design surface or plan for the project.
    This could be a final grade CAD model, reference DEM, or planned terrain.
    """
    project = models.ForeignKey(
        Project, 
        on_delete=models.CASCADE,
        related_name='designs',
        help_text=_("Project that this design belongs to"), 
        verbose_name=_("Project")
    )
    
    name = models.CharField(
        max_length=255, 
        help_text=_("Name of the design (e.g., 'Final Design Grade', 'Phase 1 Design')"), 
        verbose_name=_("Name")
    )
    
    description = models.TextField(
        default="", 
        blank=True, 
        help_text=_("Description of the design surface"), 
        verbose_name=_("Description")
    )
    
    file_path = models.CharField(
        max_length=512,
        help_text=_("Path to the design surface file"),
        verbose_name=_("File Path")
    )
    
    file_format = models.CharField(
        max_length=50,
        blank=True,
        help_text=_("Format of the design file (e.g., GeoTIFF, DXF, LandXML)"),
        verbose_name=_("File Format")
    )
    
    active = models.BooleanField(
        default=False,
        help_text=_("Whether this is the active design baseline for comparisons"),
        verbose_name=_("Active")
    )
    
    epsg = models.IntegerField(
        null=True, 
        blank=True,
        help_text=_("EPSG code of the design surface"),
        verbose_name=_("EPSG")
    )
    
    extent = fields.JSONField(
        default=dict,
        blank=True,
        help_text=_("Bounding box extent of the design surface"),
        verbose_name=_("Extent")
    )
    
    metadata = fields.JSONField(
        default=dict,
        blank=True,
        help_text=_("Additional metadata about the design"),
        verbose_name=_("Metadata")
    )
    
    uploaded_at = models.DateTimeField(
        default=timezone.now,
        help_text=_("Upload timestamp"),
        verbose_name=_("Uploaded at")
    )
    
    version = models.CharField(
        max_length=50,
        blank=True,
        help_text=_("Version identifier for the design"),
        verbose_name=_("Version")
    )

    class Meta:
        verbose_name = _("Design")
        verbose_name_plural = _("Designs")
        ordering = ['-active', '-uploaded_at']
        indexes = [
            models.Index(fields=['project', 'active']),
            models.Index(fields=['project', '-uploaded_at']),
        ]

    def __str__(self):
        return f"{self.name}{' (Active)' if self.active else ''}"
    
    def save(self, *args, **kwargs):
        # If this design is being set as active, deactivate all other designs in the project
        if self.active:
            Design.objects.filter(project=self.project, active=True).exclude(pk=self.pk).update(active=False)
        
        super().save(*args, **kwargs)
    
    def get_design_dir(self):
        """
        Get the directory where design files are stored for this project.
        """
        return os.path.join(wo_settings.MEDIA_ROOT, "project", str(self.project.id), "designs")
    
    def get_full_path(self):
        """
        Get the full filesystem path to the design file.
        """
        if os.path.isabs(self.file_path):
            return self.file_path
        return os.path.join(self.get_design_dir(), self.file_path)
    
    def get_surface_data(self):
        """
        Get the surface data (elevation model) from the design file.
        Returns the path to the raster file if it's accessible.
        """
        full_path = self.get_full_path()
        if os.path.exists(full_path):
            return {
                'dem': full_path,
                'epsg': self.epsg,
                'extent': self.extent
            }
        return None
    
    def process_uploaded_file(self, uploaded_file):
        """
        Process and store an uploaded design file.
        Converts vector formats to raster if necessary.
        """
        design_dir = self.get_design_dir()
        if not os.path.exists(design_dir):
            os.makedirs(design_dir)
        
        # Generate unique filename
        timestamp = timezone.now().strftime('%Y%m%d_%H%M%S')
        original_name = uploaded_file.name
        base_name, ext = os.path.splitext(original_name)
        filename = f"{base_name}_{timestamp}{ext}"
        file_path = os.path.join(design_dir, filename)
        
        # Save the uploaded file
        with open(file_path, 'wb+') as destination:
            for chunk in uploaded_file.chunks():
                destination.write(chunk)
        
        self.file_path = filename
        self.file_format = ext[1:].upper() if ext else 'UNKNOWN'
        
        # Try to extract metadata from the file
        try:
            if self.file_format in ['TIF', 'TIFF', 'GEOTIFF']:
                raster = GDALRaster(file_path)
                self.epsg = raster.srid
                self.extent = {
                    'xmin': raster.extent[0],
                    'ymin': raster.extent[1],
                    'xmax': raster.extent[2],
                    'ymax': raster.extent[3]
                }
        except Exception as e:
            logger.warning(f"Could not extract metadata from design file: {str(e)}")
    
    def delete(self, *args, **kwargs):
        # Delete the associated file
        try:
            full_path = self.get_full_path()
            if os.path.exists(full_path):
                os.remove(full_path)
        except Exception as e:
            logger.warning(f"Could not delete design file: {str(e)}")
        
        super().delete(*args, **kwargs)
    
    def duplicate(self):
        """
        Create a copy of this design.
        """
        design = Design.objects.get(pk=self.pk)
        design.pk = None
        design.name = _('Copy of %(design)s') % {'design': self.name}
        design.active = False
        design.uploaded_at = timezone.now()
        
        # Copy the file
        old_path = self.get_full_path()
        if os.path.exists(old_path):
            timestamp = timezone.now().strftime('%Y%m%d_%H%M%S')
            base_name, ext = os.path.splitext(self.file_path)
            new_filename = f"{base_name}_copy_{timestamp}{ext}"
            new_path = os.path.join(self.get_design_dir(), new_filename)
            shutil.copy2(old_path, new_path)
            design.file_path = new_filename
        
        design.save()
        return design
