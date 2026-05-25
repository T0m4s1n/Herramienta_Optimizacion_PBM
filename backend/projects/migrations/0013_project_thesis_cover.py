from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0012_project_editor_style_profile"),
    ]

    operations = [
        migrations.AddField(
            model_name="project",
            name="thesis_cover",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
