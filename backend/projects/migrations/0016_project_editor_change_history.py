from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0015_preparejob_current_section_index"),
    ]

    operations = [
        migrations.AddField(
            model_name="project",
            name="editor_change_history",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
