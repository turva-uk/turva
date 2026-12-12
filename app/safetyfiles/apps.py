from django.apps import AppConfig


class SafetyFilesConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "app.safetyfiles"
    label = "safetyfiles"
    verbose_name = "Safety files"

    def ready(self) -> None:
        # Registers the system check that refuses to start without a scanner.
        from . import scanners  # noqa: F401
