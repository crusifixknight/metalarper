from django.urls import path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    DeveloperViewSet,
    GameReviewListCreateView,
    GameViewSet,
    GenreViewSet,
    LoginView,
    ProfileAvatarView,
    ProfileGameCreateView,
    ProfileGameDeleteView,
    ProfileUpdateView,
    RegisterView,
    ReplyDetailView,
    ReviewDetailView,
    ReviewModerationView,
    ReviewReplyCreateView,
    ReviewStampCreateView,
    ReviewStampDeleteView,
    RuleListView,
    StampViewSet,
    UserBlockView,
    UserProfileView,
    UserUnblockView,
)

router = DefaultRouter()
router.register("games", GameViewSet, basename="game")
router.register("genres", GenreViewSet, basename="genre")
router.register("developers", DeveloperViewSet, basename="developer")
router.register("stamps", StampViewSet, basename="stamp")

urlpatterns = router.urls + [
    path("rules/", RuleListView.as_view(), name="rule-list"),
    path(
        "games/<slug:slug>/reviews/",
        GameReviewListCreateView.as_view(),
        name="game-reviews",
    ),
    path(
        "reviews/<int:pk>/",
        ReviewDetailView.as_view(),
        name="review-detail",
    ),
    path(
        "reviews/<int:review_id>/replies/",
        ReviewReplyCreateView.as_view(),
        name="review-replies",
    ),
    path(
        "replies/<int:pk>/",
        ReplyDetailView.as_view(),
        name="reply-detail",
    ),
    path(
        "reviews/<int:review_id>/stamps/",
        ReviewStampCreateView.as_view(),
        name="review-stamps",
    ),
    path(
        "reviews/<int:review_id>/stamps/<int:stamp_id>/",
        ReviewStampDeleteView.as_view(),
        name="review-stamp-detail",
    ),
    path(
        "reviews/<int:pk>/moderation/",
        ReviewModerationView.as_view(),
        name="review-moderation",
    ),
    path(
        "users/<str:username>/",
        UserProfileView.as_view(),
        name="user-profile",
    ),
    path(
        "users/<str:username>/block/",
        UserBlockView.as_view(),
        name="user-block",
    ),
    path(
        "users/<str:username>/unblock/",
        UserUnblockView.as_view(),
        name="user-unblock",
    ),
    path(
        "profile/games/",
        ProfileGameCreateView.as_view(),
        name="profile-games",
    ),
    path(
        "profile/",
        ProfileUpdateView.as_view(),
        name="profile-detail",
    ),
    path(
        "profile/avatar/",
        ProfileAvatarView.as_view(),
        name="profile-avatar",
    ),
    path(
        "profile/games/<str:kind>/<slug:slug>/",
        ProfileGameDeleteView.as_view(),
        name="profile-game-detail",
    ),
    path("auth/register/", RegisterView.as_view(), name="auth-register"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="auth-refresh"),
]
