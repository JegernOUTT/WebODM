import os
import logging
import json
from enum import Enum
from django.db import models
from django.contrib.postgres import fields
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from django.contrib.gis.geos import GEOSGeometry
from django.contrib.gis.db.models.fields import GeometryField
from .project import Project
from .survey import Survey
from .design import Design

logger = logging.getLogger('app.logger')


class MeasurementType(Enum):
    DISTANCE = 'distance'
    AREA = 'area'
    VOLUME = 'volume'
    CUT_FILL = 'cut_fill'
    STOCKPILE = 'stockpile'
    ELEVATION_PROFILE = 'elevation_profile'
    POINT_ELEVATION = 'point_elevation'


class SurfaceType(Enum):
    SURVEY = 'survey'
    DESIGN = 'design'
    PLANE = 'plane'


class Measurement(models.Model):
    """
    Stores user-created measurement objects (polygons, polylines, points) and their results.
    Measurements can compare surfaces (surveys vs surveys, surveys vs designs) for volume calculations.
    """
    
    MEASUREMENT_TYPE_CHOICES = [
        (MeasurementType.DISTANCE.value, _('Distance')),
        (MeasurementType.AREA.value, _('Area')),
        (MeasurementType.VOLUME.value, _('Volume')),
        (MeasurementType.CUT_FILL.value, _('Cut/Fill')),
        (MeasurementType.STOCKPILE.value, _('Stockpile')),
        (MeasurementType.ELEVATION_PROFILE.value, _('Elevation Profile')),
        (MeasurementType.POINT_ELEVATION.value, _('Point Elevation')),
    ]
    
    SURFACE_TYPE_CHOICES = [
        (SurfaceType.SURVEY.value, _('Survey')),
        (SurfaceType.DESIGN.value, _('Design')),
        (SurfaceType.PLANE.value, _('Plane')),
    ]
    
    project = models.ForeignKey(
        Project, 
        on_delete=models.CASCADE,
        related_name='measurements',
        help_text=_("Project that this measurement belongs to"), 
        verbose_name=_("Project")
    )
    
    name = models.CharField(
        max_length=255,
        help_text=_("Label for the measurement (e.g., 'Stockpile 7 volume', 'Trench A length')"),
        verbose_name=_("Name")
    )
    
    description = models.TextField(
        default="",
        blank=True,
        help_text=_("Additional notes about the measurement"),
        verbose_name=_("Description")
    )
    
    measurement_type = models.CharField(
        max_length=50,
        choices=MEASUREMENT_TYPE_CHOICES,
        help_text=_("Type of measurement"),
        verbose_name=_("Measurement Type")
    )
    
    geometry = GeometryField(
        srid=4326,
        help_text=_("The drawn geometry of the measurement (polygon, line, or point)"),
        verbose_name=_("Geometry")
    )
    
    # Surface references for comparisons
    from_surface_type = models.CharField(
        max_length=20,
        choices=SURFACE_TYPE_CHOICES,
        null=True,
        blank=True,
        help_text=_("Type of the 'from' surface"),
        verbose_name=_("From Surface Type")
    )
    
    from_survey = models.ForeignKey(
        Survey,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='measurements_from',
        help_text=_("Survey used as 'from' surface"),
        verbose_name=_("From Survey")
    )
    
    from_design = models.ForeignKey(
        Design,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='measurements_from',
        help_text=_("Design used as 'from' surface"),
        verbose_name=_("From Design")
    )
    
    to_surface_type = models.CharField(
        max_length=20,
        choices=SURFACE_TYPE_CHOICES,
        null=True,
        blank=True,
        help_text=_("Type of the 'to' surface"),
        verbose_name=_("To Surface Type")
    )
    
    to_survey = models.ForeignKey(
        Survey,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='measurements_to',
        help_text=_("Survey used as 'to' surface"),
        verbose_name=_("To Survey")
    )
    
    to_design = models.ForeignKey(
        Design,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='measurements_to',
        help_text=_("Design used as 'to' surface"),
        verbose_name=_("To Design")
    )
    
    # Measurement results
    length = models.FloatField(
        null=True,
        blank=True,
        help_text=_("Length measurement result (meters)"),
        verbose_name=_("Length")
    )
    
    area_2d = models.FloatField(
        null=True,
        blank=True,
        help_text=_("2D horizontal area (square meters)"),
        verbose_name=_("2D Area")
    )
    
    area_3d = models.FloatField(
        null=True,
        blank=True,
        help_text=_("3D surface area (square meters)"),
        verbose_name=_("3D Area")
    )
    
    volume = models.FloatField(
        null=True,
        blank=True,
        help_text=_("Total volume (cubic meters)"),
        verbose_name=_("Volume")
    )
    
    cut_volume = models.FloatField(
        null=True,
        blank=True,
        help_text=_("Cut volume for cut/fill measurements (cubic meters)"),
        verbose_name=_("Cut Volume")
    )
    
    fill_volume = models.FloatField(
        null=True,
        blank=True,
        help_text=_("Fill volume for cut/fill measurements (cubic meters)"),
        verbose_name=_("Fill Volume")
    )
    
    net_volume = models.FloatField(
        null=True,
        blank=True,
        help_text=_("Net volume (fill - cut) for cut/fill measurements (cubic meters)"),
        verbose_name=_("Net Volume")
    )
    
    elevation_profile = fields.JSONField(
        default=list,
        blank=True,
        help_text=_("Elevation profile data for line measurements"),
        verbose_name=_("Elevation Profile")
    )
    
    point_elevation = models.FloatField(
        null=True,
        blank=True,
        help_text=_("Elevation at a point (meters)"),
        verbose_name=_("Point Elevation")
    )
    
    # Additional settings
    base_elevation = models.FloatField(
        null=True,
        blank=True,
        help_text=_("Base elevation for volume calculations (meters)"),
        verbose_name=_("Base Elevation")
    )
    
    calculation_parameters = fields.JSONField(
        default=dict,
        blank=True,
        help_text=_("Parameters used for the calculation"),
        verbose_name=_("Calculation Parameters")
    )
    
    # Metadata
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
    
    created_by = models.ForeignKey(
        'auth.User',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='measurements_created',
        help_text=_("User who created this measurement"),
        verbose_name=_("Created By")
    )

    class Meta:
        verbose_name = _("Measurement")
        verbose_name_plural = _("Measurements")
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['project', '-created_at']),
            models.Index(fields=['project', 'measurement_type']),
            models.Index(fields=['from_survey', 'to_survey']),
            models.Index(fields=['from_design', 'to_design']),
        ]

    def __str__(self):
        return f"{self.name} ({self.get_measurement_type_display()})"
    
    def get_from_surface(self):
        """
        Get the 'from' surface object (Survey or Design).
        """
        if self.from_surface_type == SurfaceType.SURVEY.value:
            return self.from_survey
        elif self.from_surface_type == SurfaceType.DESIGN.value:
            return self.from_design
        return None
    
    def get_to_surface(self):
        """
        Get the 'to' surface object (Survey or Design).
        """
        if self.to_surface_type == SurfaceType.SURVEY.value:
            return self.to_survey
        elif self.to_surface_type == SurfaceType.DESIGN.value:
            return self.to_design
        return None
    
    def set_surfaces(self, from_surface=None, to_surface=None):
        """
        Set the surface references for comparison measurements.
        """
        # Set 'from' surface
        if from_surface:
            if isinstance(from_surface, Survey):
                self.from_surface_type = SurfaceType.SURVEY.value
                self.from_survey = from_surface
                self.from_design = None
            elif isinstance(from_surface, Design):
                self.from_surface_type = SurfaceType.DESIGN.value
                self.from_design = from_surface
                self.from_survey = None
        
        # Set 'to' surface
        if to_surface:
            if isinstance(to_surface, Survey):
                self.to_surface_type = SurfaceType.SURVEY.value
                self.to_survey = to_surface
                self.to_design = None
            elif isinstance(to_surface, Design):
                self.to_surface_type = SurfaceType.DESIGN.value
                self.to_design = to_surface
                self.to_survey = None
    
    def duplicate(self):
        """
        Create a copy of this measurement with the same geometry and settings.
        """
        measurement = Measurement.objects.get(pk=self.pk)
        measurement.pk = None
        measurement.name = _('Copy of %(measurement)s') % {'measurement': self.name}
        measurement.created_at = timezone.now()
        
        # Clear results as they may no longer be valid
        measurement.length = None
        measurement.area_2d = None
        measurement.area_3d = None
        measurement.volume = None
        measurement.cut_volume = None
        measurement.fill_volume = None
        measurement.net_volume = None
        measurement.elevation_profile = []
        measurement.point_elevation = None
        
        measurement.save()
        return measurement
    
    def to_geojson(self):
        """
        Export measurement as GeoJSON feature.
        """
        properties = {
            'id': str(self.id),
            'name': self.name,
            'type': self.measurement_type,
            'created_at': self.created_at.isoformat(),
        }
        
        # Add measurement results
        if self.length is not None:
            properties['length'] = self.length
        if self.area_2d is not None:
            properties['area_2d'] = self.area_2d
        if self.area_3d is not None:
            properties['area_3d'] = self.area_3d
        if self.volume is not None:
            properties['volume'] = self.volume
        if self.cut_volume is not None:
            properties['cut_volume'] = self.cut_volume
        if self.fill_volume is not None:
            properties['fill_volume'] = self.fill_volume
        if self.net_volume is not None:
            properties['net_volume'] = self.net_volume
        
        return {
            'type': 'Feature',
            'geometry': json.loads(self.geometry.geojson),
            'properties': properties
        }
