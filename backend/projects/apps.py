from django.apps import AppConfig


class ProjectsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "projects"

    def ready(self) -> None:  # pragma: no cover - Django wiring
        # Importar signals para que se registren los receivers (cleanup de
        # archivos en object storage al borrar ProjectAsset).
        from . import signals  # noqa: F401

