import os
import logging
from django.db import models
from django.contrib.postgres import fields
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from .project import Project
from .task import Task

logger = logging.getLogger('app.logger')


class Survey(models.Model):
    """
    Represents a specific survey instance (e.g., a drone flight on a certain date yielding a map).
    Each survey is associated with geospatial datasets produced from that survey.
    """
    project = models.ForeignKey(
        Project, 
        on_delete=models.CASCADE, 
        related_name='surveys',
        help_text=_("Project that this survey belongs to"), 
        verbose_name=_("Project")
    )
    
    task = models.OneToOneField(
        Task,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='survey',
        help_text=_("Task that holds the processing outputs for this survey"),
        verbose_name=_("Task")
    )
    
    name = models.CharField(
        max_length=255, 
        help_text=_("Descriptive name for the survey (e.g., 'June 2025 Survey')"), 
        verbose_name=_("Name")
    )
    
    date = models.DateField(
        default=timezone.now,
        help_text=_("Date when the survey was conducted"), 
        verbose_name=_("Survey Date")
    )
    
    description = models.TextField(
        default="", 
        blank=True, 
        help_text=_("Additional notes about the survey (pilot, conditions, etc.)"), 
        verbose_name=_("Description")
    )
    
    metadata = fields.JSONField(
        default=dict, 
        blank=True,
        help_text=_("Additional metadata (pilot name, weather conditions, etc.)"),
        verbose_name=_("Metadata")
    )
    
    created_at = models.DateTimeField(
        default=timezone.now, 
        help_text=_("Creation timestamp"), 
        verbose_name=_("Created at")
    )
    
    updated_at = models.DateTimeField(
        auto_now=True,
        help_text=_("Last update timestamp"),
        verbose_name=_("Updated at")
    )

    class Meta:
        verbose_name = _("Survey")
        verbose_name_plural = _("Surveys")
        ordering = ['-date', '-created_at']
        indexes = [
            models.Index(fields=['project', '-date']),
            models.Index(fields=['project', '-created_at']),
        ]

    def __str__(self):
        return f"{self.name} ({self.date})"
    
    def get_surface_data(self):
        """
        Get the surface data (DSM/DTM) from the associated task.
        Returns paths to the elevation models if available.
        """
        if not self.task:
            return None
            
        surface_data = {}
        
        # Check for DSM
        dsm_path = self.task.assets_path("odm_dem", "dsm.tif")
        if os.path.exists(dsm_path):
            surface_data['dsm'] = dsm_path
            
        # Check for DTM
        dtm_path = self.task.assets_path("odm_dem", "dtm.tif")
        if os.path.exists(dtm_path):
            surface_data['dtm'] = dtm_path
            
        # Get extent information
        if self.task.dsm_extent:
            surface_data['extent'] = self.task.dsm_extent
        elif self.task.dtm_extent:
            surface_data['extent'] = self.task.dtm_extent
            
        return surface_data if surface_data else None
    
    def get_orthophoto(self):
        """
        Get the orthophoto from the associated task if available.
        """
        if not self.task:
            return None
            
        orthophoto_path = self.task.assets_path("odm_orthophoto", "odm_orthophoto.tif")
        if os.path.exists(orthophoto_path):
            return orthophoto_path
        return None
    
    @property
    def is_complete(self):
        """
        Check if the survey has completed processing.
        """
        from nodeodm import status_codes
        return self.task and self.task.status == status_codes.COMPLETED
    
    def duplicate(self):
        """
        Create a copy of this survey (without the task association).
        """
        survey = Survey.objects.get(pk=self.pk)
        survey.pk = None
        survey.task = None
        survey.name = _('Copy of %(survey)s') % {'survey': self.name}
        survey.created_at = timezone.now()
        survey.save()
        return survey
