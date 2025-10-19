#!/usr/bin/env python
"""
Initialize the Survey Management System for WebODM
Run this script after applying migrations to set up the survey system.
"""

import os
import sys
import django

# Setup Django environment
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "webodm.settings")
django.setup()

from django.db import connection
from django.core.management import call_command

def check_survey_tables():
    """Check if survey management tables exist"""
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public' 
            AND table_name IN ('app_survey', 'app_design', 'app_measurement')
        """)
        tables = [row[0] for row in cursor.fetchall()]
    return tables

def main():
    print("=" * 60)
    print("WebODM Survey Management System Initialization")
    print("=" * 60)
    
    # Check if tables exist
    existing_tables = check_survey_tables()
    
    if not existing_tables:
        print("\n📦 Survey management tables not found.")
        print("   Run the following command to create them:")
        print("   python manage.py migrate app 0045_add_survey_design_measurement")
        return
    
    print("\n✅ Survey management tables found:")
    for table in existing_tables:
        print(f"   - {table}")
    
    # Import existing tasks as surveys if desired
    from app.models import Project, Task, Survey
    from nodeodm import status_codes
    
    projects_with_tasks = Project.objects.filter(task__status=status_codes.COMPLETED).distinct()
    
    if projects_with_tasks.exists():
        print(f"\n📊 Found {projects_with_tasks.count()} projects with completed tasks")
        
        migrate = input("\nWould you like to create surveys from existing completed tasks? (y/n): ")
        
        if migrate.lower() == 'y':
            created_count = 0
            for project in projects_with_tasks:
                tasks = project.task_set.filter(status=status_codes.COMPLETED)
                for task in tasks:
                    # Check if task already has a survey
                    if not hasattr(task, 'survey'):
                        survey = Survey.objects.create(
                            project=project,
                            task=task,
                            name=task.name or f"Survey from Task {task.id}",
                            date=task.created_at.date(),
                            description=f"Auto-generated from task {task.id}",
                            metadata={
                                'migrated_from_task': str(task.id),
                                'images_count': task.images_count,
                                'processing_time': task.processing_time
                            }
                        )
                        created_count += 1
                        print(f"   ✓ Created survey for task: {task.name or task.id}")
            
            print(f"\n✅ Created {created_count} surveys from existing tasks")
    
    print("\n🎉 Survey Management System is ready!")
    print("\nYou can now:")
    print("  1. Access surveys through the Mars3D viewer (press 'S' key)")
    print("  2. Save measurements persistently (press 'P' key)")
    print("  3. Compare volumes between surfaces (press 'C' key)")
    print("  4. Upload design surfaces through the API")
    print("\nAPI Endpoints:")
    print("  - /api/surveys/ - Manage surveys")
    print("  - /api/designs/ - Upload and manage design surfaces")
    print("  - /api/measurements/ - Create and retrieve measurements")

if __name__ == "__main__":
    main()
