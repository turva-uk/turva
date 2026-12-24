from django.apps import AppConfig


class RemindersConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "app.reminders"
    label = "reminders"
    verbose_name = "Reminders"
