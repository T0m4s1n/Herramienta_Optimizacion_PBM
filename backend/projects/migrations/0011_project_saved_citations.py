from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0010_editor_superdoc_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="project",
            name="saved_citations",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
