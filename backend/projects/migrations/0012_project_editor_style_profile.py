from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0011_project_saved_citations"),
    ]

    operations = [
        migrations.AddField(
            model_name="project",
            name="editor_style_profile",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
