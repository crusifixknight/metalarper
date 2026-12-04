"""Role and account-state checks shared by the API.

The moderator role is a real Django permission (``api.change_game``), not a
separate flag: the «Модераторы» group grants it and superusers have it
implicitly. A blocked profile keeps full read access but cannot write any
user-generated content or change its own profile.
"""

from rest_framework.permissions import SAFE_METHODS, BasePermission


def is_moderator(user) -> bool:
    """Whether the user may edit games and moderate user content."""
    return bool(
        getattr(user, "is_authenticated", False)
        and user.is_active
        and user.has_perm("api.change_game")
    )


def is_blocked(user) -> bool:
    """Whether the user's profile is currently blocked by a moderator."""
    if not getattr(user, "is_authenticated", False):
        return False

    profile = getattr(user, "profile", None)
    return bool(profile is not None and profile.blocked_at is not None)


class IsModerator(BasePermission):
    """Allow only users with the moderator permission."""

    message = "Moderator permission is required."

    def has_permission(self, request, view):
        return is_moderator(request.user)


class IsNotBlocked(BasePermission):
    """Reject writes from blocked users while keeping reads available."""

    message = "Your profile is blocked."

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return not is_blocked(request.user)
