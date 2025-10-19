# Generated manually for survey management features

import django.contrib.gis.db.models.fields
import django.contrib.postgres.fields.jsonb
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('app', '0044_task_console_link'),
    ]

    operations = [
        # Create Survey model
        migrations.CreateModel(
            name='Survey',
            fields=[
                ('id', models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(help_text="Descriptive name for the survey (e.g., 'June 2025 Survey')", max_length=255, verbose_name='Name')),
                ('date', models.DateField(default=django.utils.timezone.now, help_text='Date when the survey was conducted', verbose_name='Survey Date')),
                ('description', models.TextField(blank=True, default='', help_text='Additional notes about the survey (pilot, conditions, etc.)', verbose_name='Description')),
                ('metadata', django.contrib.postgres.fields.jsonb.JSONField(blank=True, default=dict, help_text='Additional metadata (pilot name, weather conditions, etc.)', verbose_name='Metadata')),
                ('created_at', models.DateTimeField(default=django.utils.timezone.now, help_text='Creation timestamp', verbose_name='Created at')),
                ('updated_at', models.DateTimeField(auto_now=True, help_text='Last update timestamp', verbose_name='Updated at')),
                ('project', models.ForeignKey(help_text='Project that this survey belongs to', on_delete=django.db.models.deletion.CASCADE, related_name='surveys', to='app.Project', verbose_name='Project')),
                ('task', models.OneToOneField(blank=True, help_text='Task that holds the processing outputs for this survey', null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='survey', to='app.Task', verbose_name='Task')),
            ],
            options={
                'verbose_name': 'Survey',
                'verbose_name_plural': 'Surveys',
                'ordering': ['-date', '-created_at'],
            },
        ),
        
        # Create Design model
        migrations.CreateModel(
            name='Design',
            fields=[
                ('id', models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(help_text="Name of the design (e.g., 'Final Design Grade', 'Phase 1 Design')", max_length=255, verbose_name='Name')),
                ('description', models.TextField(blank=True, default='', help_text='Description of the design surface', verbose_name='Description')),
                ('file_path', models.CharField(help_text='Path to the design surface file', max_length=512, verbose_name='File Path')),
                ('file_format', models.CharField(blank=True, help_text='Format of the design file (e.g., GeoTIFF, DXF, LandXML)', max_length=50, verbose_name='File Format')),
                ('active', models.BooleanField(default=False, help_text='Whether this is the active design baseline for comparisons', verbose_name='Active')),
                ('epsg', models.IntegerField(blank=True, help_text='EPSG code of the design surface', null=True, verbose_name='EPSG')),
                ('extent', django.contrib.postgres.fields.jsonb.JSONField(blank=True, default=dict, help_text='Bounding box extent of the design surface', verbose_name='Extent')),
                ('metadata', django.contrib.postgres.fields.jsonb.JSONField(blank=True, default=dict, help_text='Additional metadata about the design', verbose_name='Metadata')),
                ('uploaded_at', models.DateTimeField(default=django.utils.timezone.now, help_text='Upload timestamp', verbose_name='Uploaded at')),
                ('version', models.CharField(blank=True, help_text='Version identifier for the design', max_length=50, verbose_name='Version')),
                ('project', models.ForeignKey(help_text='Project that this design belongs to', on_delete=django.db.models.deletion.CASCADE, related_name='designs', to='app.Project', verbose_name='Project')),
            ],
            options={
                'verbose_name': 'Design',
                'verbose_name_plural': 'Designs',
                'ordering': ['-active', '-uploaded_at'],
            },
        ),
        
        # Create Measurement model
        migrations.CreateModel(
            name='Measurement',
            fields=[
                ('id', models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(help_text="Label for the measurement (e.g., 'Stockpile 7 volume', 'Trench A length')", max_length=255, verbose_name='Name')),
                ('description', models.TextField(blank=True, default='', help_text='Additional notes about the measurement', verbose_name='Description')),
                ('measurement_type', models.CharField(
                    choices=[
                        ('distance', 'Distance'),
                        ('area', 'Area'),
                        ('volume', 'Volume'),
                        ('cut_fill', 'Cut/Fill'),
                        ('stockpile', 'Stockpile'),
                        ('elevation_profile', 'Elevation Profile'),
                        ('point_elevation', 'Point Elevation'),
                    ],
                    help_text='Type of measurement',
                    max_length=50,
                    verbose_name='Measurement Type'
                )),
                ('geometry', django.contrib.gis.db.models.fields.GeometryField(help_text='The drawn geometry of the measurement (polygon, line, or point)', srid=4326, verbose_name='Geometry')),
                ('from_surface_type', models.CharField(
                    blank=True,
                    choices=[
                        ('survey', 'Survey'),
                        ('design', 'Design'),
                        ('plane', 'Plane'),
                    ],
                    help_text="Type of the 'from' surface",
                    max_length=20,
                    null=True,
                    verbose_name='From Surface Type'
                )),
                ('to_surface_type', models.CharField(
                    blank=True,
                    choices=[
                        ('survey', 'Survey'),
                        ('design', 'Design'),
                        ('plane', 'Plane'),
                    ],
                    help_text="Type of the 'to' surface",
                    max_length=20,
                    null=True,
                    verbose_name='To Surface Type'
                )),
                ('length', models.FloatField(blank=True, help_text='Length measurement result (meters)', null=True, verbose_name='Length')),
                ('area_2d', models.FloatField(blank=True, help_text='2D horizontal area (square meters)', null=True, verbose_name='2D Area')),
                ('area_3d', models.FloatField(blank=True, help_text='3D surface area (square meters)', null=True, verbose_name='3D Area')),
                ('volume', models.FloatField(blank=True, help_text='Total volume (cubic meters)', null=True, verbose_name='Volume')),
                ('cut_volume', models.FloatField(blank=True, help_text='Cut volume for cut/fill measurements (cubic meters)', null=True, verbose_name='Cut Volume')),
                ('fill_volume', models.FloatField(blank=True, help_text='Fill volume for cut/fill measurements (cubic meters)', null=True, verbose_name='Fill Volume')),
                ('net_volume', models.FloatField(blank=True, help_text='Net volume (fill - cut) for cut/fill measurements (cubic meters)', null=True, verbose_name='Net Volume')),
                ('elevation_profile', django.contrib.postgres.fields.jsonb.JSONField(blank=True, default=list, help_text='Elevation profile data for line measurements', verbose_name='Elevation Profile')),
                ('point_elevation', models.FloatField(blank=True, help_text='Elevation at a point (meters)', null=True, verbose_name='Point Elevation')),
                ('base_elevation', models.FloatField(blank=True, help_text='Base elevation for volume calculations (meters)', null=True, verbose_name='Base Elevation')),
                ('calculation_parameters', django.contrib.postgres.fields.jsonb.JSONField(blank=True, default=dict, help_text='Parameters used for the calculation', verbose_name='Calculation Parameters')),
                ('created_at', models.DateTimeField(default=django.utils.timezone.now, help_text='Creation timestamp', verbose_name='Created at')),
                ('updated_at', models.DateTimeField(auto_now=True, help_text='Last update timestamp', verbose_name='Updated at')),
                ('created_by', models.ForeignKey(blank=True, help_text='User who created this measurement', null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='measurements_created', to=settings.AUTH_USER_MODEL, verbose_name='Created By')),
                ('from_design', models.ForeignKey(blank=True, help_text="Design used as 'from' surface", null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='measurements_from', to='app.Design', verbose_name='From Design')),
                ('from_survey', models.ForeignKey(blank=True, help_text="Survey used as 'from' surface", null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='measurements_from', to='app.Survey', verbose_name='From Survey')),
                ('project', models.ForeignKey(help_text='Project that this measurement belongs to', on_delete=django.db.models.deletion.CASCADE, related_name='measurements', to='app.Project', verbose_name='Project')),
                ('to_design', models.ForeignKey(blank=True, help_text="Design used as 'to' surface", null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='measurements_to', to='app.Design', verbose_name='To Design')),
                ('to_survey', models.ForeignKey(blank=True, help_text="Survey used as 'to' surface", null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='measurements_to', to='app.Survey', verbose_name='To Survey')),
            ],
            options={
                'verbose_name': 'Measurement',
                'verbose_name_plural': 'Measurements',
                'ordering': ['-created_at'],
            },
        ),
        
        # Add indexes
        migrations.AddIndex(
            model_name='survey',
            index=models.Index(fields=['project', '-date'], name='app_survey_project_date_idx'),
        ),
        migrations.AddIndex(
            model_name='survey',
            index=models.Index(fields=['project', '-created_at'], name='app_survey_proj_created_idx'),
        ),
        migrations.AddIndex(
            model_name='design',
            index=models.Index(fields=['project', 'active'], name='app_design_project_active_idx'),
        ),
        migrations.AddIndex(
            model_name='design',
            index=models.Index(fields=['project', '-uploaded_at'], name='app_design_project_upload_idx'),
        ),
        migrations.AddIndex(
            model_name='measurement',
            index=models.Index(fields=['project', '-created_at'], name='app_measure_proj_created_idx'),
        ),
        migrations.AddIndex(
            model_name='measurement',
            index=models.Index(fields=['project', 'measurement_type'], name='app_measure_project_type_idx'),
        ),
        migrations.AddIndex(
            model_name='measurement',
            index=models.Index(fields=['from_survey', 'to_survey'], name='app_measure_survey_idx'),
        ),
        migrations.AddIndex(
            model_name='measurement',
            index=models.Index(fields=['from_design', 'to_design'], name='app_measure_design_idx'),
        ),
    ]
