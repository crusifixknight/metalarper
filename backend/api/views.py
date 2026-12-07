from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Avg, Count, OuterRef, Prefetch, Q, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from PIL import Image, UnidentifiedImageError
from rest_framework import generics, status, viewsets
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import (
    SAFE_METHODS,
    AllowAny,
    DjangoModelPermissions,
    IsAuthenticated
)
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.tokens import RefreshToken

from . import services
from .filters import GameFilter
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
    UserGame,
)
from .permissions import IsModerator, IsNotBlocked, is_moderator
from .serializers import (
    DeveloperDetailSerializer,
    DeveloperSerializer,
    GameSerializer,
    GameWriteSerializer,
    GenreSerializer,
    LoginSerializer,
    ModerationReasonSerializer,
    ProfileBioSerializer,
    ProfileGameEntrySerializer,
    ProfileGameSerializer,
    ProfileSerializer,
    RegisterSerializer,
    ReplySerializer,
    ReviewSerializer,
    RuleSectionSerializer,
    StampMarkCreateSerializer,
    StampSerializer,
    UserSerializer,
)

User = get_user_model()


class GameViewSet(viewsets.ModelViewSet):
    """Game catalog: public reads, moderator-only writes.

    Creating, changing and deleting a card requires the matching game model
    permission (the «Модераторы» group grants them); reading stays public.
    Steam data is served from the cache; stale snapshots are refreshed in the
    background so responses do not depend on the external service's speed.
    """

    serializer_class = GameSerializer
    lookup_field = "slug"

    filter_backends = [DjangoFilterBackend]
    filterset_class = GameFilter

    def get_queryset(self):
        average_rating = (
            Review.objects.filter(game=OuterRef("pk"), deleted_at__isnull=True)
            .order_by()
            .values("game")
            .annotate(value=Avg("rating"))
            .values("value")[:1]
        )
        reviews_total = (
            Review.objects.filter(game=OuterRef("pk"), deleted_at__isnull=True)
            .order_by()
            .values("game")
            .annotate(value=Count("pk"))
            .values("value")[:1]
        )
        return (
            Game.objects.select_related(
                "developer", "publisher", "steam_snapshot"
            )
            .prefetch_related("genres", "related_games")
            .annotate(
                user_rating_avg=Subquery(average_rating),
                reviews_count=Subquery(reviews_total),
            )
            .distinct()
        )

    def get_permissions(self):
        if self.request.method in SAFE_METHODS:
            return [AllowAny()]
        # POST -> add_game, PUT/PATCH -> change_game, DELETE -> delete_game.
        return [DjangoModelPermissions()]

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return GameWriteSerializer
        return GameSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["recommendations"] = getattr(self, "_recommendations", {})
        return context

    def _prepare(self, games):
        """Queue stale Steam snapshots for refresh and compute recommendations."""
        games = list(games)
        services.ensure_snapshots_async(games)
        self._recommendations = services.recommendations_for(games)

    def _write_response(self, instance, status_code=status.HTTP_200_OK):
        """Return the saved card in the same shape as the detail endpoint."""
        self._prepare([instance])
        serializer = GameSerializer(
            instance, context=self.get_serializer_context()
        )
        return Response(serializer.data, status=status_code)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        return self._write_response(instance, status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(
            instance, data=request.data, partial=partial
        )
        serializer.is_valid(raise_exception=True)
        instance = serializer.save()
        return self._write_response(instance)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)

        if page is not None:
            self._prepare(page)
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        self._prepare(queryset)
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        self._prepare([instance])
        serializer = self.get_serializer(instance)
        return Response(serializer.data)


class GenreViewSet(viewsets.ReadOnlyModelViewSet):
    """Genre directory used by the filters."""

    queryset = Genre.objects.all()
    serializer_class = GenreSerializer
    permission_classes = [AllowAny]
    lookup_field = "slug"


class DeveloperViewSet(viewsets.ReadOnlyModelViewSet):
    """Developer directory and public studio profiles.

    The list stays flat for the filters; the detail response adds the games
    the company developed and published, newest first.
    """

    serializer_class = DeveloperSerializer
    permission_classes = [AllowAny]
    lookup_field = "slug"

    def get_queryset(self):
        queryset = Developer.objects.all()
        if self.action == "retrieve":
            games = Game.objects.order_by("-release_year", "title")
            queryset = queryset.prefetch_related(
                Prefetch("games", queryset=games),
                Prefetch("published_games", queryset=games),
            )
        return queryset

    def get_serializer_class(self):
        if self.action == "retrieve":
            return DeveloperDetailSerializer
        return DeveloperSerializer


class StampViewSet(viewsets.ReadOnlyModelViewSet):
    """Public stamp catalog used by the review palette."""

    queryset = Stamp.objects.all()
    serializer_class = StampSerializer
    permission_classes = [AllowAny]


class RuleListView(generics.ListAPIView):
    """Public site rules, ordered by the admin-defined ``order``."""

    queryset = RuleSection.objects.all()
    serializer_class = RuleSectionSerializer
    permission_classes = [AllowAny]
    pagination_class = None


class GameReviewListCreateView(generics.ListCreateAPIView):
    """Reviews of one game.

    Reading is public; posting requires authentication. The author and the
    game always come from the session and the URL, never from the payload.
    """

    serializer_class = ReviewSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), IsNotBlocked()]
        return [AllowAny()]

    def get_game(self):
        if not hasattr(self, "_game"):
            self._game = get_object_or_404(Game, slug=self.kwargs["slug"])
        return self._game

    def get_queryset(self):
        queryset = Review.objects.filter(game=self.get_game())

        if self.request.user.is_authenticated:
            # The author keeps seeing their own moderated review to learn the
            # reason; everybody else only sees active reviews.
            queryset = queryset.filter(
                Q(deleted_at__isnull=True) | Q(author=self.request.user)
            )
        else:
            queryset = queryset.filter(deleted_at__isnull=True)

        return queryset.select_related("author__profile").prefetch_related(
            "replies__author__profile", "stamp_marks__stamp"
        )

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        game = self.get_game()
        if Review.objects.filter(game=game, author=request.user).exists():
            return Response(
                {"detail": "You have already reviewed this game."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            with transaction.atomic():
                serializer.save(game=game, author=request.user)
        except IntegrityError:
            # A concurrent request won the race; the unique constraint fired.
            return Response(
                {"detail": "You have already reviewed this game."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        headers = self.get_success_headers(serializer.data)
        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED,
            headers=headers,
        )


class ReviewDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Edit or delete your own review; other users' reviews are invisible."""

    serializer_class = ReviewSerializer
    permission_classes = [IsAuthenticated, IsNotBlocked]
    http_method_names = ["patch", "delete", "head", "options"]

    def get_queryset(self):
        return Review.objects.filter(
            author=self.request.user,
            deleted_at__isnull=True,
        ).select_related("author__profile")


class ReviewReplyCreateView(generics.CreateAPIView):
    """Post a reply to a review.

    Any authenticated user may reply, including the review's author. The
    author comes from the session, the review from the URL.
    """

    serializer_class = ReplySerializer
    permission_classes = [IsAuthenticated, IsNotBlocked]

    def get_review(self):
        if not hasattr(self, "_review"):
            self._review = get_object_or_404(
                Review, pk=self.kwargs["review_id"], deleted_at__isnull=True
            )
        return self._review

    def perform_create(self, serializer):
        serializer.save(review=self.get_review(), author=self.request.user)


class ReplyDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Edit or delete your own reply; other users' replies are invisible."""

    serializer_class = ReplySerializer
    permission_classes = [IsAuthenticated, IsNotBlocked]
    http_method_names = ["patch", "delete", "head", "options"]

    def get_queryset(self):
        return ReviewReply.objects.filter(
            author=self.request.user,
        ).select_related("author__profile")


class ReviewStampCreateView(APIView):
    """Attach one stamp to a review; your own review cannot be stamped.

    A user may install the same stamp several times, so each request adds one
    installation instead of toggling.
    """

    permission_classes = [IsAuthenticated, IsNotBlocked]

    def post(self, request, review_id):
        review = get_object_or_404(
            Review, pk=review_id, deleted_at__isnull=True
        )
        if review.author_id == request.user.pk:
            return Response(
                {"detail": "You cannot stamp your own review."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = StampMarkCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        stamp = serializer.validated_data["stamp"]
        ReviewStamp.objects.create(
            review=review,
            stamp=stamp,
            author=request.user,
        )

        marks = ReviewStamp.objects.filter(review=review, stamp=stamp)
        return Response(
            {
                "id": stamp.pk,
                "emoji": stamp.emoji,
                "text": stamp.text,
                "count": marks.count(),
                "by_me": True,
            },
            status=status.HTTP_201_CREATED,
        )


class ReviewStampDeleteView(APIView):
    """Remove one of your own stamp installations from a review."""

    permission_classes = [IsAuthenticated, IsNotBlocked]

    def delete(self, request, review_id, stamp_id):
        review = get_object_or_404(
            Review, pk=review_id, deleted_at__isnull=True
        )
        mark = (
            ReviewStamp.objects.filter(
                review=review,
                stamp_id=stamp_id,
                author=request.user,
            )
            .order_by("-created_at", "-id")
            .first()
        )
        if mark is None:
            return Response(
                {"detail": "You have not stamped this review with that stamp."},
                status=status.HTTP_404_NOT_FOUND,
            )

        mark.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class UserProfileView(generics.RetrieveAPIView):
    """Public profile: username, avatar, favorite and recent games.

    Only active users are reachable; email is never exposed. The lists are
    fetched in one prefetch and split by kind in the serializer.
    """

    serializer_class = ProfileSerializer
    permission_classes = [AllowAny]
    lookup_field = "username"

    def get_queryset(self):
        entries = Prefetch(
            "game_lists",
            queryset=UserGame.objects.filter(
                kind=UserGame.FAVORITE
            ).select_related("game").order_by("-added_at", "-id"),
            to_attr="game_entries",
        )
        return User.objects.filter(is_active=True).prefetch_related(entries)


class ProfileGameCreateView(APIView):
    """Add a game to one of the current user's profile lists."""

    permission_classes = [IsAuthenticated, IsNotBlocked]

    def post(self, request):
        serializer = ProfileGameSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        game = serializer.validated_data["game"]
        kind = serializer.validated_data["kind"]

        if UserGame.objects.filter(
            user=request.user,
            game=game,
            kind=kind,
        ).exists():
            return Response(
                {"detail": "Game is already in this list."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            with transaction.atomic():
                entry = UserGame.objects.create(
                    user=request.user,
                    game=game,
                    kind=kind,
                )
        except IntegrityError:
            # A concurrent request won the race; the unique constraint fired.
            return Response(
                {"detail": "Game is already in this list."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            ProfileGameEntrySerializer(
                entry, context={"request": request}
            ).data,
            status=status.HTTP_201_CREATED,
        )


class ProfileGameDeleteView(APIView):
    """Remove a game from one of the current user's lists.

    Idempotent: a missing entry or an unknown game still returns 204, so the
    frontend can use the same action for an add/remove toggle.
    """

    permission_classes = [IsAuthenticated, IsNotBlocked]

    def delete(self, request, kind, slug):
        if kind not in dict(UserGame.KIND_CHOICES):
            return Response(
                {"detail": "Unknown game list."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        UserGame.objects.filter(
            user=request.user,
            kind=kind,
            game__slug=slug,
        ).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProfileUpdateView(APIView):
    """Update the current user's public profile text."""

    permission_classes = [IsAuthenticated, IsNotBlocked]

    def patch(self, request):
        serializer = ProfileBioSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        if "bio" in serializer.validated_data:
            profile, _ = Profile.objects.get_or_create(user=request.user)
            profile.bio = serializer.validated_data["bio"]
            profile.save()
            # Keep the request user's cached reverse relation in sync so the
            # response shows the new value even when the row was preloaded.
            request.user.profile = profile

        return Response(
            ProfileSerializer(request.user, context={"request": request}).data
        )


AVATAR_MAX_BYTES = 5 * 1024 * 1024
AVATAR_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}


class ProfileAvatarView(APIView):
    """Upload, replace or reset the current user's avatar.

    The profile row is created lazily on the first upload. The file is
    validated by Pillow; the size is checked before the image is opened so a
    huge upload is rejected cheaply.
    """

    permission_classes = [IsAuthenticated, IsNotBlocked]
    parser_classes = [MultiPartParser, FormParser]

    def _profile_response(self, request):
        return Response(
            ProfileSerializer(request.user, context={"request": request}).data
        )

    def patch(self, request):
        upload = request.FILES.get("avatar")

        if upload is None:
            return Response(
                {"avatar": ["No avatar file was provided."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if upload.size > AVATAR_MAX_BYTES:
            return Response(
                {"avatar": ["Avatar must be 5 MB or smaller."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if upload.content_type not in AVATAR_CONTENT_TYPES:
            return Response(
                {"avatar": ["Avatar must be a JPEG, PNG or WebP image."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            Image.open(upload).verify()
        except (UnidentifiedImageError, OSError):
            return Response(
                {"avatar": ["The uploaded file is not a valid image."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Pillow consumes the stream while verifying.
        upload.seek(0)
        profile, _ = Profile.objects.get_or_create(user=request.user)
        previous = profile.avatar
        profile.avatar = upload
        profile.save()

        if previous and previous.name != profile.avatar.name:
            previous.delete(save=False)

        return self._profile_response(request)

    def delete(self, request):
        profile = getattr(request.user, "profile", None)

        if profile is not None and profile.avatar:
            profile.avatar.delete(save=False)
            profile.avatar = None
            profile.save()

        return self._profile_response(request)


class ReviewModerationView(APIView):
    """Soft-delete another user's review with a mandatory reason.

    The row stays in the database so the author can see why it was removed;
    public lists and the game aggregates exclude it.
    """

    permission_classes = [IsAuthenticated, IsModerator]

    def post(self, request, pk):
        review = get_object_or_404(Review, pk=pk, deleted_at__isnull=True)
        serializer = ModerationReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        review.deleted_at = timezone.now()
        review.deleted_by = request.user
        review.deletion_reason = serializer.validated_data["reason"]
        review.save(
            update_fields=["deleted_at", "deleted_by", "deletion_reason"]
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class UserBlockView(APIView):
    """Block a non-moderator profile; the reason is mandatory."""

    permission_classes = [IsAuthenticated, IsModerator]

    def post(self, request, username):
        user = get_object_or_404(User, username=username, is_active=True)

        if user.pk == request.user.pk:
            return Response(
                {"detail": "You cannot block yourself."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if is_moderator(user):
            return Response(
                {"detail": "Moderators cannot be blocked."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = ModerationReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        profile, _ = Profile.objects.get_or_create(user=user)
        if profile.blocked_at is not None:
            return Response(
                {"detail": "User is already blocked."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        profile.blocked_at = timezone.now()
        profile.blocked_by = request.user
        profile.block_reason = serializer.validated_data["reason"]
        profile.save(
            update_fields=[
                "blocked_at",
                "blocked_by",
                "block_reason",
                "updated_at",
            ]
        )

        return Response(
            ProfileSerializer(user, context={"request": request}).data
        )


class UserUnblockView(APIView):
    """Lift a block; idempotent for profiles that are not blocked."""

    permission_classes = [IsAuthenticated, IsModerator]

    def post(self, request, username):
        user = get_object_or_404(User, username=username, is_active=True)
        profile = getattr(user, "profile", None)

        if profile is not None and profile.blocked_at is not None:
            profile.blocked_at = None
            profile.blocked_by = None
            profile.block_reason = ""
            profile.save(
                update_fields=[
                    "blocked_at",
                    "blocked_by",
                    "block_reason",
                    "updated_at",
                ]
            )

        return Response(
            ProfileSerializer(user, context={"request": request}).data
        )


class RegisterView(APIView):
    """Public registration: creates a user and returns JWT tokens."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        refresh = RefreshToken.for_user(user)

        return Response(
            {
                "user": UserSerializer(
                    user, context={"request": request}
                ).data,
                "access": str(refresh.access_token),
                "refresh": str(refresh),
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    """Public login: authenticates a user and returns JWT tokens."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get_authenticate_header(self, request):
        """Keep 401 (not DRF's 403 fallback) and advertise the Bearer scheme."""
        return JWTAuthentication().authenticate_header(request)

    def post(self, request):
        serializer = LoginSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.user

        refresh = RefreshToken.for_user(user)

        return Response(
            {
                "user": UserSerializer(
                    user, context={"request": request}
                ).data,
                "access": str(refresh.access_token),
                "refresh": str(refresh),
            }
        )
