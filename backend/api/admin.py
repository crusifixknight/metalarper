from django.contrib import admin

from .models import (
    Developer,
    Game,
    Genre,
    Profile,
    Review,
    ReviewReply,
    ReviewStamp,
    RuleSection,
    Stamp,
    SteamSnapshot,
    UserGame,
)


@admin.register(Developer)
class DeveloperAdmin(admin.ModelAdmin):
    list_display = ("name", "slug")
    search_fields = ("name",)


@admin.register(Genre)
class GenreAdmin(admin.ModelAdmin):
    list_display = ("name", "slug")
    search_fields = ("name",)


@admin.register(Game)
class GameAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "release_year",
        "developer",
        "publisher",
        "age_rating",
        "steam_appid",
        "created_at",
    )
    list_filter = ("developer", "publisher", "genres", "release_year")
    search_fields = (
        "title",
        "developer__name",
        "publisher__name",
        "genres__name",
        "=steam_appid",
    )
    list_select_related = ("developer", "publisher")
    filter_horizontal = ("genres", "related_games")
    fieldsets = (
        (
            None,
            {
                "fields": (
                    "title",
                    "slug",
                    "release_year",
                    "developer",
                    "publisher",
                )
            },
        ),
        ("Каталог", {"fields": ("genres", "related_games", "description", "age_rating", "cover")}),
        ("Steam", {"fields": ("steam_appid",)}),
    )


@admin.register(Stamp)
class StampAdmin(admin.ModelAdmin):
    """Stamp catalog: fully managed here, users only attach stamps."""

    list_display = ("emoji", "text")
    search_fields = ("text",)


@admin.register(RuleSection)
class RuleSectionAdmin(admin.ModelAdmin):
    """Public site rules: sections are added and reordered here."""

    list_display = ("title", "order", "updated_at")
    list_editable = ("order",)
    ordering = ("order", "id")
    search_fields = ("title", "body")
    save_on_top = True


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "avatar", "bio", "blocked_at", "blocked_by", "updated_at")
    list_filter = ("blocked_at",)
    search_fields = ("user__username", "user__email")
    list_select_related = ("user", "blocked_by")


@admin.register(UserGame)
class UserGameAdmin(admin.ModelAdmin):
    """Profile lists are managed by their owners; inspection only."""

    list_display = ("user", "kind", "game", "added_at")
    list_filter = ("kind", "added_at")
    search_fields = ("user__username", "game__title")
    list_select_related = ("user", "game")
    readonly_fields = ("user", "game", "kind", "added_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = (
        "game",
        "author",
        "rating",
        "created_at",
        "deleted_at",
        "deleted_by",
    )
    list_filter = ("rating", "created_at", "deleted_at")
    search_fields = ("game__title", "author__username", "text")
    list_select_related = ("game", "author", "deleted_by")
    readonly_fields = ("deleted_at", "deleted_by", "deletion_reason")


@admin.register(ReviewReply)
class ReviewReplyAdmin(admin.ModelAdmin):
    """Replies are written by users; the admin is for inspection only."""

    list_display = ("review", "author", "created_at")
    list_filter = ("created_at",)
    search_fields = ("review__game__title", "author__username", "text")
    list_select_related = ("review", "author")
    readonly_fields = (
        "review",
        "author",
        "text",
        "created_at",
        "updated_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ReviewStamp)
class ReviewStampAdmin(admin.ModelAdmin):
    """Stamp installations are written by users; inspection only."""

    list_display = ("review", "stamp", "author", "created_at")
    list_filter = ("stamp", "created_at")
    search_fields = (
        "review__game__title",
        "stamp__text",
        "author__username",
    )
    list_select_related = ("review", "stamp", "author")
    readonly_fields = ("review", "stamp", "author", "created_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(SteamSnapshot)
class SteamSnapshotAdmin(admin.ModelAdmin):
    """Read-only cache: populated by background requests."""

    list_display = (
        "game",
        "current_players",
        "rating_stars",
        "rating_votes",
        "last_updated",
        "refreshed_at",
    )
    list_select_related = ("game",)
    search_fields = ("game__title", "game__steam_appid")
    readonly_fields = (
        "game",
        "current_players",
        "rating_stars",
        "rating_votes",
        "last_updated",
        "refreshed_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
