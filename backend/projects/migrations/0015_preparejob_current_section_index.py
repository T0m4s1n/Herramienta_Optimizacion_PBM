from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("projects", "0014_project_document_format"),
    ]

    operations = [
        migrations.AddField(
            model_name="preparejob",
            name="current_section_index",
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
    ]
