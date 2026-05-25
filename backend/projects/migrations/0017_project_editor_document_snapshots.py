from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("projects", "0016_project_editor_change_history"),
    ]

    operations = [
        migrations.AddField(
            model_name="project",
            name="editor_document_snapshots",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
