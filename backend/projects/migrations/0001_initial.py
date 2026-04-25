import uuid

from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="Project",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("owner_email", models.EmailField(db_index=True, max_length=254)),
                ("name", models.CharField(max_length=200)),
                ("template", models.CharField(choices=[("blank", "blank"), ("report", "report"), ("proposal", "proposal"), ("wiki", "wiki"), ("memo", "memo"), ("carta", "carta")], max_length=20)),
                ("status", models.CharField(choices=[("draft", "draft"), ("review", "review"), ("ready", "ready")], default="draft", max_length=20)),
                ("content", models.TextField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("owner", models.ForeignKey(on_delete=models.deletion.CASCADE, related_name="projects", to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name="ProjectSection",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("title", models.CharField(max_length=200)),
                ("body", models.TextField(blank=True)),
                ("project", models.ForeignKey(on_delete=models.deletion.CASCADE, related_name="sections", to="projects.project")),
            ],
        ),
    ]

