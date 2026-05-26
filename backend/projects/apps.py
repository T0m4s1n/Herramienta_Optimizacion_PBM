from django.apps import AppConfig


class ProjectsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "projects"

    def ready(self) -> None:  # pragma: no cover - Django wiring
        # Import signals so receivers register (object storage cleanup on ProjectAsset delete).
        from . import signals  # noqa: F401

