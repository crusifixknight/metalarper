"""App configuration for the catalog API.

The moderator role is a regular Django group with model permissions, so the
moderator editing mode lives entirely in the Django admin: games can be
created, changed and deleted, while developers and genres are read-only
reference data used by the game form.
"""

from django.apps import AppConfig, apps
from django.db.models.signals import post_migrate

#: Group name that grants the moderator role. Assigned by a superuser in
#: the admin; a moderator also needs ``is_staff`` to sign in there.
MODERATOR_GROUP = "Модераторы"

#: Model/codename pairs granted to the moderator group. Games are fully
#: editable; developers and genres are only viewable so that the game form's
#: drop-down lists and filters keep working.
MODERATOR_PERMISSIONS = (
    ("game", "add_game"),
    ("game", "change_game"),
    ("game", "delete_game"),
    ("game", "view_game"),
    ("developer", "view_developer"),
    ("genre", "view_genre"),
)


def create_moderator_group():
    """Create the moderator group and grant its permissions (idempotent).

    Called from ``post_migrate`` instead of a data migration: Django creates
    model permissions in its own ``post_migrate`` handler, so a migration may
    run before those rows exist. Running it again is safe and also restores
    the permissions if they were revoked by mistake.
    """
    # Imported lazily: this module is loaded while the app registry is being
    # populated, when model modules cannot be imported yet.
    from django.contrib.auth.models import Group, Permission
    from django.contrib.contenttypes.models import ContentType

    group, _ = Group.objects.get_or_create(name=MODERATOR_GROUP)

    permissions = []
    for model_name, codename in MODERATOR_PERMISSIONS:
        content_type = ContentType.objects.get_for_model(
            apps.get_model("api", model_name)
        )
        permission, _ = Permission.objects.get_or_create(
            content_type=content_type, codename=codename
        )
        permissions.append(permission)

    group.permissions.set(permissions)


def _on_post_migrate(sender, app_config, **kwargs):
    """Set up the moderator role once per migrate run, for this app only."""
    if app_config.label != "api":
        return
    create_moderator_group()


class ApiConfig(AppConfig):
    name = "api"

    def ready(self):
        post_migrate.connect(
            _on_post_migrate,
            dispatch_uid="api.create_moderator_group",
            weak=False,
        )
