from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("projects", "0003_alter_requirementattachment_file"),
    ]

    operations = [
        migrations.AddField(
            model_name="aimessage",
            name="reasoning_effort",
            field=models.CharField(blank=True, max_length=20),
        ),
        migrations.AddField(
            model_name="preparejob",
            name="reasoning_effort",
            field=models.CharField(blank=True, max_length=20),
        ),
    ]
