from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0013_project_thesis_cover"),
    ]

    operations = [
        migrations.AddField(
            model_name="project",
            name="document_format",
            field=models.CharField(default="apa7", max_length=32),
        ),
        migrations.AddField(
            model_name="project",
            name="document_format_overrides",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
