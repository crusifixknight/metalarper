from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Max
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed

from . import services
from .models import (
    Developer,
    Game,
    Genre,
    Review,
    ReviewReply,
    RuleSection,
    Stamp,
    UserGame,
)
from .permissions import is_blocked, is_moderator

User = get_user_model()


def avatar_url(user, request):
    """Absolute (or relative) URL of the user's avatar, if any."""
    profile = getattr(user, "profile", None)
    if profile is None or not profile.avatar:
        return None

    url = profile.avatar.url
    return request.build_absolute_uri(url) if request is not None else url


class UserSerializer(serializers.ModelSerializer):
    avatar = serializers.SerializerMethodField()
    is_moderator = serializers.SerializerMethodField()
    is_blocked = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "avatar",
            "is_moderator",
            "is_blocked",
        )
        read_only_fields = fields

    def get_avatar(self, obj):
        return avatar_url(obj, self.context.get("request"))

    def get_is_moderator(self, obj):
        return is_moderator(obj)

    def get_is_blocked(self, obj):
        return is_blocked(obj)


class RegisterSerializer(serializers.Serializer):
    """Public sign-up: validates credentials and creates a regular user."""

    username = serializers.CharField(
        max_length=150,
        validators=[UnicodeUsernameValidator()],
    )
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password_confirm = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError(
                "A user with that username already exists."
            )
        return value

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError(
                "A user with that email already exists."
            )
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError(
                {"password_confirm": "Passwords do not match."}
            )

        candidate = User(username=attrs["username"], email=attrs["email"])
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": exc.messages})

        return attrs

    def create(self, validated_data):
        validated_data.pop("password_confirm")
        return User.objects.create_user(**validated_data)


class LoginSerializer(serializers.Serializer):
    """Authenticate an existing user by username and password."""

    username = serializers.CharField(write_only=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        user = authenticate(
            request=self.context.get("request"),
            username=attrs["username"],
            password=attrs["password"],
        )
        if user is None or not user.is_active:
            raise AuthenticationFailed(
                {
                    "detail": "Invalid username or password.",
                    "code": "invalid_credentials",
                }
            )

        self.user = user
        return attrs


class DeveloperSerializer(serializers.ModelSerializer):
    class Meta:
        model = Developer
        fields = ("id", "name", "slug")


class GenreSerializer(serializers.ModelSerializer):
    class Meta:
        model = Genre
        fields = ("id", "name", "slug")


class GameBriefSerializer(serializers.ModelSerializer):
    """Short card used for related and recommended games."""

    class Meta:
        model = Game
        fields = ("id", "title", "slug", "release_year", "cover")


class DeveloperDetailSerializer(DeveloperSerializer):
    """Public studio profile: games the company developed and published."""

    developed_games = GameBriefSerializer(
        source="games", many=True, read_only=True
    )
    published_games = GameBriefSerializer(many=True, read_only=True)

    class Meta(DeveloperSerializer.Meta):
        fields = (
            "id",
            "name",
            "slug",
            "developed_games",
            "published_games",
        )


class GameSerializer(serializers.ModelSerializer):
    developer = DeveloperSerializer(read_only=True)
    publisher = DeveloperSerializer(read_only=True)
    genres = GenreSerializer(many=True, read_only=True)
    steam = serializers.SerializerMethodField()
    related_games = serializers.SerializerMethodField()
    recommended_games = serializers.SerializerMethodField()
    user_rating_avg = serializers.SerializerMethodField()
    reviews_count = serializers.SerializerMethodField()

    class Meta:
        model = Game
        fields = (
            "id",
            "title",
            "slug",
            "release_year",
            "developer",
            "publisher",
            "genres",
            "description",
            "age_rating",
            "cover",
            "user_rating_avg",
            "reviews_count",
            "steam",
            "related_games",
            "recommended_games",
        )

    def get_steam(self, obj: Game):
        """Steam data from the cache; without a snapshot - nulls and is_stale=true."""
        appid = obj.steam_appid
        if not appid:
            return None

        snapshot = services.get_snapshot(obj)

        return {
            "appid": appid,
            "store_url": services.store_url(appid),
            "current_players": (
                snapshot.current_players if snapshot else None
            ),
            "rating_stars": (
                float(snapshot.rating_stars)
                if snapshot and snapshot.rating_stars is not None
                else None
            ),
            "rating_votes": snapshot.rating_votes if snapshot else None,
            "last_updated": (
                snapshot.last_updated.isoformat()
                if snapshot and snapshot.last_updated
                else None
            ),
            "is_stale": services.is_stale(snapshot),
        }

    def get_related_games(self, obj: Game):
        return GameBriefSerializer(
            obj.related_games.all(), many=True, context=self.context
        ).data

    def get_recommended_games(self, obj: Game):
        recommendations = self.context.get("recommendations") or {}
        games = recommendations.get(obj.id, [])
        return GameBriefSerializer(
            games, many=True, context=self.context
        ).data

    def get_user_rating_avg(self, obj: Game):
        average = getattr(obj, "user_rating_avg", None)
        return round(float(average), 1) if average is not None else None

    def get_reviews_count(self, obj: Game):
        return getattr(obj, "reviews_count", None) or 0


class GameWriteSerializer(serializers.ModelSerializer):
    """Create or update a game card.

    Relations are passed as IDs of existing records: moderators edit the
    catalog, but do not manage the developer and genre directories. The view
    renders the response with ``GameSerializer``, so a write returns the same
    shape as the detail endpoint.
    """

    developer = serializers.PrimaryKeyRelatedField(
        queryset=Developer.objects.all()
    )
    publisher = serializers.PrimaryKeyRelatedField(
        queryset=Developer.objects.all(),
        required=False,
        allow_null=True,
    )
    genres = serializers.PrimaryKeyRelatedField(
        queryset=Genre.objects.all(),
        many=True,
        required=False,
    )
    related_games = serializers.PrimaryKeyRelatedField(
        queryset=Game.objects.all(),
        many=True,
        required=False,
    )

    class Meta:
        model = Game
        fields = (
            "title",
            "slug",
            "release_year",
            "developer",
            "publisher",
            "genres",
            "description",
            "age_rating",
            "cover",
            "steam_appid",
            "related_games",
        )

    def validate_related_games(self, value):
        if self.instance is not None and self.instance in value:
            raise serializers.ValidationError(
                "A game cannot be related to itself."
            )
        return value


class ReviewAuthorSerializer(serializers.ModelSerializer):
    """Public author card: enough to render "who wrote this review"."""

    avatar = serializers.SerializerMethodField()
    is_moderator = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "username", "avatar", "is_moderator")
        read_only_fields = fields

    def get_avatar(self, obj):
        return avatar_url(obj, self.context.get("request"))

    def get_is_moderator(self, obj):
        return is_moderator(obj)


class ReplySerializer(serializers.ModelSerializer):
    """Reply to a review; the author comes from the session."""

    author = ReviewAuthorSerializer(read_only=True)

    class Meta:
        model = ReviewReply
        fields = (
            "id",
            "author",
            "text",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "author", "created_at", "updated_at")


class StampSerializer(serializers.ModelSerializer):
    """Public stamp catalog entry."""

    class Meta:
        model = Stamp
        fields = ("id", "emoji", "text")
        read_only_fields = fields


class RuleSectionSerializer(serializers.ModelSerializer):
    """One public section of the site rules page."""

    class Meta:
        model = RuleSection
        fields = ("id", "title", "body", "order", "updated_at")
        read_only_fields = fields


class StampMarkCreateSerializer(serializers.Serializer):
    """Payload for attaching one stamp to a review."""

    stamp = serializers.PrimaryKeyRelatedField(queryset=Stamp.objects.all())


class ReviewSerializer(serializers.ModelSerializer):
    author = ReviewAuthorSerializer(read_only=True)
    rating = serializers.IntegerField(min_value=0, max_value=5)
    replies = ReplySerializer(many=True, read_only=True)
    stamps = serializers.SerializerMethodField()
    is_deleted = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = (
            "id",
            "author",
            "rating",
            "text",
            "is_deleted",
            "deletion_reason",
            "replies",
            "stamps",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "author",
            "is_deleted",
            "deletion_reason",
            "created_at",
            "updated_at",
        )

    def get_is_deleted(self, obj):
        return obj.deleted_at is not None

    def get_stamps(self, obj):
        """Group stamp installations into `{id, emoji, text, count, by_me}`."""
        request = self.context.get("request")
        user = getattr(request, "user", None)
        user_id = user.pk if user is not None and user.is_authenticated else None

        grouped = {}
        for mark in obj.stamp_marks.all():
            stamp = mark.stamp
            entry = grouped.setdefault(
                stamp.pk,
                {
                    "id": stamp.pk,
                    "emoji": stamp.emoji,
                    "text": stamp.text,
                    "count": 0,
                    "by_me": False,
                },
            )
            entry["count"] += 1
            if user_id is not None and mark.author_id == user_id:
                entry["by_me"] = True
        return sorted(grouped.values(), key=lambda item: item["text"])


class ProfileSerializer(serializers.ModelSerializer):
    """Public user profile: username, avatar, bio and the two game lists."""

    #: How many distinct games the automatic recent-activity list shows.
    RECENT_LIMIT = 8

    id = serializers.IntegerField(source="pk", read_only=True)
    avatar = serializers.SerializerMethodField()
    bio = serializers.SerializerMethodField()
    is_moderator = serializers.SerializerMethodField()
    is_blocked = serializers.SerializerMethodField()
    block_reason = serializers.SerializerMethodField()
    favorite_games = serializers.SerializerMethodField()
    recent_games = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "date_joined",
            "avatar",
            "bio",
            "is_moderator",
            "is_blocked",
            "block_reason",
            "favorite_games",
            "recent_games",
        )
        read_only_fields = fields

    def get_avatar(self, obj):
        return avatar_url(obj, self.context.get("request"))

    def get_bio(self, obj):
        profile = getattr(obj, "profile", None)
        return profile.bio if profile is not None else ""

    def get_is_moderator(self, obj):
        return is_moderator(obj)

    def get_is_blocked(self, obj):
        return is_blocked(obj)

    def get_block_reason(self, obj):
        """The reason is private to the owner and the moderators."""
        profile = getattr(obj, "profile", None)
        if profile is None or profile.blocked_at is None:
            return None

        request = self.context.get("request")
        viewer = getattr(request, "user", None)

        if viewer is None or not viewer.is_authenticated:
            return None

        if viewer.pk == obj.pk or is_moderator(viewer):
            return profile.block_reason

        return None

    def _games(self, obj, kind):
        entries = getattr(obj, "game_entries", None)
        if entries is None:
            entries = (
                UserGame.objects.filter(user=obj, kind=kind)
                .select_related("game")
                .order_by("-added_at", "-id")
            )

        games = [entry.game for entry in entries if entry.kind == kind]
        return GameBriefSerializer(
            games, many=True, context=self.context
        ).data

    def get_favorite_games(self, obj):
        return self._games(obj, UserGame.FAVORITE)

    def get_recent_games(self, obj):
        """Games of the user's latest reviews, newest activity first.

        Only reviews count (not replies); each game appears once, even if the
        user reviewed it more than once in the past.
        """
        latest = (
            Review.objects.filter(author=obj, deleted_at__isnull=True)
            .values("game_id")
            .annotate(last=Max("created_at"))
            .order_by("-last", "-game_id")[: self.RECENT_LIMIT]
        )
        game_ids = [row["game_id"] for row in latest]
        games = Game.objects.in_bulk(game_ids)
        ordered = [games[game_id] for game_id in game_ids if game_id in games]
        return GameBriefSerializer(
            ordered, many=True, context=self.context
        ).data


class ProfileBioSerializer(serializers.Serializer):
    """Payload for the owner's «о себе» field."""

    bio = serializers.CharField(
        max_length=500,
        allow_blank=True,
        required=False,
        trim_whitespace=True,
    )


class ModerationReasonSerializer(serializers.Serializer):
    """Mandatory explanation attached to a moderator action."""

    reason = serializers.CharField(
        min_length=3,
        max_length=500,
        trim_whitespace=True,
    )


class ProfileGameSerializer(serializers.Serializer):
    """Payload for adding a game to one of the current user's lists."""
    game = serializers.PrimaryKeyRelatedField(queryset=Game.objects.all())
    kind = serializers.ChoiceField(choices=UserGame.KIND_CHOICES)


class ProfileGameEntrySerializer(serializers.ModelSerializer):
    """One list entry returned after adding a game."""

    game = GameBriefSerializer(read_only=True)

    class Meta:
        model = UserGame
        fields = ("id", "kind", "added_at", "game")
        read_only_fields = fields
