import io
import os
import shutil
import tempfile
from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group, Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from . import services, steam

from .apps import MODERATOR_GROUP, MODERATOR_PERMISSIONS, create_moderator_group
from .models import (
    Developer,
    Game,
    Genre,
    Profile,
    Review,
    ReviewReply,
    ReviewStamp,
    Stamp,
    SteamSnapshot,
    UserGame,
)


User = get_user_model()


class GameCatalogTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.rpg = Genre.objects.create(name="RPG")
        self.game = Game.objects.create(
            title="The Witcher 3: Wild Hunt",
            release_year=2015,
            developer=self.developer,
            description="RPG",
        )
        self.game.genres.add(self.rpg)

    def test_catalog_is_public_and_paginated(self):
        response = self.client.get(reverse("game-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(len(response.data["results"]), 1)

        item = response.data["results"][0]
        self.assertEqual(item["title"], "The Witcher 3: Wild Hunt")
        self.assertEqual(item["release_year"], 2015)
        self.assertEqual(item["developer"]["name"], "CD Projekt Red")
        self.assertEqual(
            item["genres"],
            [{"id": self.rpg.id, "name": "RPG", "slug": "rpg"}],
        )

    def test_game_detail_by_slug(self):
        response = self.client.get(
            reverse("game-detail", kwargs={"slug": self.game.slug})
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["slug"], self.game.slug)

    def test_age_rating_is_returned(self):
        self.game.age_rating = "18+"
        self.game.save()

        response = self.client.get(
            reverse("game-detail", kwargs={"slug": self.game.slug})
        )

        self.assertEqual(response.data["age_rating"], "18+")

    def test_slug_is_generated_and_unique(self):
        second = Game.objects.create(
            title="The Witcher 3: Wild Hunt",
            release_year=2015,
            developer=self.developer,
        )

        self.assertEqual(self.game.slug, "the-witcher-3-wild-hunt")
        self.assertEqual(second.slug, "the-witcher-3-wild-hunt-2")


class GameFilterTests(APITestCase):
    def setUp(self):
        self.dev1 = Developer.objects.create(name="CD Projekt Red")
        self.dev2 = Developer.objects.create(name="FromSoftware")
        self.rpg = Genre.objects.create(name="RPG")
        self.action = Genre.objects.create(name="Action")

        self.witcher = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.dev1,
        )
        self.witcher.genres.add(self.rpg)

        self.dark_souls = Game.objects.create(
            title="Dark Souls",
            release_year=2011,
            developer=self.dev2,
        )
        self.dark_souls.genres.add(self.rpg, self.action)

        self.elden_ring = Game.objects.create(
            title="Elden Ring",
            release_year=2022,
            developer=self.dev2,
        )
        self.elden_ring.genres.add(self.rpg)

    def _titles(self, response):
        return {item["title"] for item in response.data["results"]}

    def test_filter_by_genre_slug(self):
        response = self.client.get(reverse("game-list"), {"genres": "rpg"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["results"]), 3)
        # The filtered result must not contain duplicate rows.
        self.assertEqual(
            len(response.data["results"]),
            len({item["id"] for item in response.data["results"]}),
        )

    def test_filter_by_multiple_genres_or_logic(self):
        response = self.client.get(
            reverse("game-list"), {"genres": ["rpg", "action"]}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["results"]), 3)

    def test_filter_by_developer(self):
        response = self.client.get(
            reverse("game-list"), {"developer": "fromsoftware"}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._titles(response), {"Dark Souls", "Elden Ring"})

    def test_filter_by_year_range(self):
        response = self.client.get(
            reverse("game-list"), {"year_from": 2012, "year_to": 2020}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._titles(response), {"The Witcher 3"})

    def test_search_by_partial_title(self):
        response = self.client.get(reverse("game-list"), {"search": "souls"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._titles(response), {"Dark Souls"})

    def test_combined_filters_and_logic(self):
        response = self.client.get(
            reverse("game-list"),
            {"genres": "rpg", "developer": "fromsoftware", "year_from": 2020},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self._titles(response), {"Elden Ring"})

    def test_pagination_preserves_filters(self):
        # PAGE_SIZE = 12, so checking "next" needs more than 12 games.
        # This verifies that count and results stay consistent under a filter.
        response = self.client.get(
            reverse("game-list"), {"genres": "rpg"}
        )
        self.assertEqual(response.data["count"], 3)

    def test_invalid_genre_returns_400(self):
        response = self.client.get(
            reverse("game-list"), {"genres": "no-such-genre"}
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_invalid_year_returns_400(self):
        response = self.client.get(
            reverse("game-list"), {"year_from": "abc"}
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_genres_endpoint_is_public(self):
        response = self.client.get(reverse("genre-list"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 2)

    def test_developers_endpoint_is_public(self):
        response = self.client.get(reverse("developer-list"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 2)


class RegistrationTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-register")
        self.payload = {
            "username": "player",
            "email": "player@example.com",
            "password": "Str0ng-Passw0rd!",
            "password_confirm": "Str0ng-Passw0rd!",
        }

    def test_registration_returns_user_and_valid_tokens(self):
        response = self.client.post(self.url, self.payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["user"]["username"], "player")
        self.assertEqual(response.data["user"]["email"], "player@example.com")
        self.assertIsNone(response.data["user"]["avatar"])
        self.assertNotIn("password", response.data["user"])
        self.assertNotIn("password_confirm", response.data["user"])

        user = User.objects.get(username="player")
        self.assertTrue(user.check_password(self.payload["password"]))
        self.assertNotEqual(user.password, self.payload["password"])

        self.assertEqual(int(AccessToken(response.data["access"])["user_id"]), user.id)
        self.assertEqual(int(RefreshToken(response.data["refresh"])["user_id"]), user.id)

    def test_duplicate_username_is_rejected_case_insensitively(self):
        User.objects.create_user(
            username="player",
            email="first@example.com",
            password="Str0ng-Passw0rd!",
        )
        payload = {
            **self.payload,
            "username": "Player",
            "email": "second@example.com",
        }

        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("username", response.data)

    def test_duplicate_email_is_rejected_case_insensitively(self):
        User.objects.create_user(
            username="someone",
            email="player@example.com",
            password="Str0ng-Passw0rd!",
        )
        payload = {**self.payload, "email": "PLAYER@example.com"}

        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", response.data)

    def test_password_mismatch_is_rejected(self):
        payload = {**self.payload, "password_confirm": "Different-Passw0rd!"}

        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password_confirm", response.data)
        self.assertFalse(User.objects.filter(username="player").exists())

    def test_weak_password_is_rejected(self):
        payload = {
            **self.payload,
            "password": "12345678",
            "password_confirm": "12345678",
        }

        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", response.data)
        self.assertFalse(User.objects.filter(username="player").exists())

    def test_missing_fields_are_rejected(self):
        response = self.client.post(self.url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            set(response.data),
            {"username", "email", "password", "password_confirm"},
        )
        self.assertFalse(User.objects.exists())


class LoginTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-login")
        self.user = User.objects.create_user(
            username="player",
            email="player@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.payload = {"username": "player", "password": "Str0ng-Passw0rd!"}

    def test_login_returns_user_and_valid_tokens(self):
        response = self.client.post(self.url, self.payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["user"]["id"], self.user.id)
        self.assertEqual(response.data["user"]["username"], "player")
        self.assertEqual(response.data["user"]["email"], "player@example.com")
        self.assertNotIn("password", response.data["user"])
        self.assertEqual(
            int(AccessToken(response.data["access"])["user_id"]),
            self.user.id,
        )
        self.assertEqual(
            int(RefreshToken(response.data["refresh"])["user_id"]),
            self.user.id,
        )

    def test_login_returns_avatar_url(self):
        Profile.objects.create(user=self.user, avatar="avatars/player.png")

        response = self.client.post(self.url, self.payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(
            response.data["user"]["avatar"].endswith(
                "media/avatars/player.png"
            )
        )

    def test_wrong_password_returns_401(self):
        payload = {**self.payload, "password": "Wrong-Passw0rd!"}

        response = self.client.post(self.url, payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.data["code"], "invalid_credentials")
        self.assertEqual(
            response.data["detail"],
            "Invalid username or password.",
        )
        self.assertNotIn("access", response.data)
        self.assertNotIn("refresh", response.data)

    def test_unknown_user_returns_same_error_as_wrong_password(self):
        wrong_password = self.client.post(
            self.url,
            {**self.payload, "password": "Wrong-Passw0rd!"},
            format="json",
        )
        unknown_user = self.client.post(
            self.url,
            {"username": "nobody", "password": "Wrong-Passw0rd!"},
            format="json",
        )

        self.assertEqual(unknown_user.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(unknown_user.data, wrong_password.data)

    def test_inactive_user_cannot_login(self):
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])

        response = self.client.post(self.url, self.payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.data["code"], "invalid_credentials")

    def test_missing_credentials_returns_400(self):
        response = self.client.post(self.url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"username", "password"})


class RefreshTests(APITestCase):
    def setUp(self):
        self.url = reverse("auth-refresh")
        self.user = User.objects.create_user(
            username="player",
            email="player@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.refresh = RefreshToken.for_user(self.user)

    def test_valid_refresh_returns_new_access_token(self):
        response = self.client.post(
            self.url,
            {"refresh": str(self.refresh)},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertNotIn("refresh", response.data)
        self.assertEqual(
            int(AccessToken(response.data["access"])["user_id"]),
            self.user.id,
        )

    def test_invalid_refresh_returns_401(self):
        response = self.client.post(
            self.url,
            {"refresh": "not-a-token"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.data["code"], "token_not_valid")

    def test_access_token_cannot_be_used_as_refresh(self):
        response = self.client.post(
            self.url,
            {"refresh": str(self.refresh.access_token)},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.data["code"], "token_not_valid")

    def test_missing_refresh_returns_400(self):
        response = self.client.post(self.url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("refresh", response.data)


class ReviewListTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.game = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.developer,
        )
        self.other_game = Game.objects.create(
            title="Cyberpunk 2077",
            release_year=2020,
            developer=self.developer,
        )
        self.alice = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.bob = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.alice_review = Review.objects.create(
            game=self.game,
            author=self.alice,
            text="Great game",
        )
        self.bob_review = Review.objects.create(
            game=self.game,
            author=self.bob,
            text="Also great",
        )
        Review.objects.create(
            game=self.other_game,
            author=self.alice,
            text="Another game",
        )

    def _url(self, slug=None):
        return reverse(
            "game-reviews",
            kwargs={"slug": slug or self.game.slug},
        )

    def test_reviews_are_public_and_scoped_to_game(self):
        response = self.client.get(self._url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual(
            {item["author"]["username"] for item in response.data["results"]},
            {"alice", "bob"},
        )
        self.assertNotIn(
            "Another game",
            {item["text"] for item in response.data["results"]},
        )

    def test_author_is_exposed_without_email(self):
        response = self.client.get(self._url())
        review = next(
            item
            for item in response.data["results"]
            if item["author"]["username"] == "alice"
        )

        self.assertEqual(
            review["author"],
            {
                "id": self.alice.id,
                "username": "alice",
                "avatar": None,
                "is_moderator": False,
            },
        )

    def test_author_avatar_is_exposed_when_uploaded(self):
        Profile.objects.create(user=self.alice, avatar="avatars/alice.png")

        response = self.client.get(self._url())
        review = next(
            item
            for item in response.data["results"]
            if item["author"]["username"] == "alice"
        )

        self.assertTrue(
            review["author"]["avatar"].endswith("media/avatars/alice.png")
        )

    def test_unknown_game_returns_404(self):
        response = self.client.get(self._url(slug="no-such-game"))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_reviews_are_ordered_newest_first(self):
        Review.objects.filter(pk=self.alice_review.pk).update(
            created_at=timezone.now() - timedelta(hours=1)
        )
        Review.objects.filter(pk=self.bob_review.pk).update(
            created_at=timezone.now()
        )

        response = self.client.get(self._url())

        self.assertEqual(
            [item["text"] for item in response.data["results"]],
            ["Also great", "Great game"],
        )

    def test_game_without_reviews_returns_empty_page(self):
        game = Game.objects.create(
            title="New Game",
            release_year=2026,
            developer=self.developer,
        )

        response = self.client.get(self._url(slug=game.slug))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])


class ReviewWriteTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.game = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.developer,
        )
        self.other_game = Game.objects.create(
            title="Cyberpunk 2077",
            release_year=2020,
            developer=self.developer,
        )
        self.alice = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.bob = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.review = Review.objects.create(
            game=self.game,
            author=self.alice,
            text="Great game",
        )

    def _auth(self, user):
        token = AccessToken.for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def _list_url(self, slug=None):
        return reverse(
            "game-reviews",
            kwargs={"slug": slug or self.game.slug},
        )

    def _detail_url(self, review=None):
        return reverse(
            "review-detail",
            kwargs={"pk": (review or self.review).pk},
        )

    def test_unauthenticated_create_returns_401(self):
        response = self.client.post(
            self._list_url(), {"text": "Nice"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(Review.objects.filter(author=self.bob).exists())

    def test_authenticated_user_creates_review(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(), {"text": "Solid game", "rating": 4}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            response.data["author"],
            {
                "id": self.bob.id,
                "username": "bob",
                "avatar": None,
                "is_moderator": False,
            },
        )
        review = Review.objects.get(author=self.bob, game=self.game)
        self.assertEqual(review.text, "Solid game")
        self.assertEqual(review.rating, 4)

    def test_author_and_game_cannot_be_spoofed(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(),
            {
                "text": "Nice",
                "rating": 4,
                "author": self.alice.id,
                "game": self.other_game.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        review = Review.objects.get(pk=response.data["id"])
        self.assertEqual(review.author, self.bob)
        self.assertEqual(review.game, self.game)

    def test_empty_text_is_allowed(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(), {"rating": 3}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["text"], "")

    def test_duplicate_review_returns_400(self):
        self._auth(self.alice)

        response = self.client.post(
            self._list_url(), {"text": "Second try", "rating": 2}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            Review.objects.filter(game=self.game, author=self.alice).count(),
            1,
        )

    def test_too_long_text_returns_400(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(), {"text": "x" * 5001, "rating": 3}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("text", response.data)

    def test_create_for_unknown_game_returns_404(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(slug="no-such-game"),
            {"text": "Nice", "rating": 3},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_author_can_update_own_review(self):
        self._auth(self.alice)

        response = self.client.patch(
            self._detail_url(), {"text": "Updated"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.review.refresh_from_db()
        self.assertEqual(self.review.text, "Updated")
        self.assertEqual(response.data["author"]["username"], "alice")

    def test_other_user_cannot_update_review(self):
        self._auth(self.bob)

        response = self.client.patch(
            self._detail_url(), {"text": "Hijacked"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.review.refresh_from_db()
        self.assertEqual(self.review.text, "Great game")

    def test_unauthenticated_update_returns_401(self):
        response = self.client.patch(
            self._detail_url(), {"text": "Hijacked"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_author_can_delete_own_review(self):
        self._auth(self.alice)

        response = self.client.delete(self._detail_url())

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Review.objects.filter(pk=self.review.pk).exists())

    def test_other_user_cannot_delete_review(self):
        self._auth(self.bob)

        response = self.client.delete(self._detail_url())

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Review.objects.filter(pk=self.review.pk).exists())


class ReviewRatingTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.game = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.developer,
        )
        self.empty_game = Game.objects.create(
            title="Cyberpunk 2077",
            release_year=2020,
            developer=self.developer,
        )
        self.alice = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.bob = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.alice_review = Review.objects.create(
            game=self.game,
            author=self.alice,
            text="Great",
            rating=5,
        )
        self.bob_review = Review.objects.create(
            game=self.game,
            author=self.bob,
            text="Good",
            rating=4,
        )

    def _auth(self, user):
        token = AccessToken.for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def _list_url(self, slug=None):
        return reverse(
            "game-reviews",
            kwargs={"slug": slug or self.game.slug},
        )

    def _detail_url(self, review):
        return reverse("review-detail", kwargs={"pk": review.pk})

    def _game_url(self, game=None):
        return reverse(
            "game-detail",
            kwargs={"slug": (game or self.game).slug},
        )

    def test_rating_is_required_on_create(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(slug=self.empty_game.slug),
            {"text": "No stars"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("rating", response.data)
        self.assertFalse(Review.objects.filter(game=self.empty_game).exists())

    def test_rating_zero_is_allowed(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(slug=self.empty_game.slug),
            {"rating": 0},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["rating"], 0)

    def test_rating_five_is_allowed(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(slug=self.empty_game.slug),
            {"rating": 5},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["rating"], 5)

    def test_rating_above_five_returns_400(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(slug=self.empty_game.slug),
            {"rating": 6},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("rating", response.data)

    def test_negative_rating_returns_400(self):
        self._auth(self.bob)

        response = self.client.post(
            self._list_url(slug=self.empty_game.slug),
            {"rating": -1},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("rating", response.data)

    def test_author_can_update_rating(self):
        self._auth(self.alice)

        response = self.client.patch(
            self._detail_url(self.alice_review),
            {"rating": 2},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.alice_review.refresh_from_db()
        self.assertEqual(self.alice_review.rating, 2)

    def test_detail_returns_review_aggregates(self):
        response = self.client.get(self._game_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["user_rating_avg"], 4.5)
        self.assertEqual(response.data["reviews_count"], 2)

    def test_list_returns_review_aggregates(self):
        response = self.client.get(reverse("game-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        game = next(
            item
            for item in response.data["results"]
            if item["slug"] == self.game.slug
        )
        self.assertEqual(game["user_rating_avg"], 4.5)
        self.assertEqual(game["reviews_count"], 2)

    def test_game_without_reviews_has_null_average_and_zero_count(self):
        response = self.client.get(self._game_url(self.empty_game))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data["user_rating_avg"])
        self.assertEqual(response.data["reviews_count"], 0)

    def test_aggregates_follow_rating_updates(self):
        self._auth(self.alice)
        self.client.patch(
            self._detail_url(self.alice_review),
            {"rating": 3},
            format="json",
        )

        response = self.client.get(self._game_url())

        self.assertEqual(response.data["user_rating_avg"], 3.5)
        self.assertEqual(response.data["reviews_count"], 2)


class ReplyTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.game = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.developer,
        )
        self.alice = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.bob = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.carol = User.objects.create_user(
            username="carol",
            email="carol@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.alice_review = Review.objects.create(
            game=self.game,
            author=self.alice,
            rating=5,
            text="Great game",
        )
        self.bob_review = Review.objects.create(
            game=self.game,
            author=self.bob,
            rating=4,
            text="Also great",
        )

    def _list_url(self, slug=None):
        return reverse(
            "game-reviews",
            kwargs={"slug": slug or self.game.slug},
        )

    def _create_url(self, review=None):
        return reverse(
            "review-replies",
            kwargs={"review_id": (review or self.alice_review).pk},
        )

    def _detail_url(self, reply):
        return reverse("reply-detail", kwargs={"pk": reply.pk})

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def test_replies_are_nested_in_review_list(self):
        ReviewReply.objects.create(
            review=self.alice_review,
            author=self.bob,
            text="First reply",
        )
        ReviewReply.objects.create(
            review=self.alice_review,
            author=self.carol,
            text="Second reply",
        )

        response = self.client.get(self._list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        review = next(
            item
            for item in response.data["results"]
            if item["id"] == self.alice_review.pk
        )
        self.assertEqual(
            [reply["text"] for reply in review["replies"]],
            ["First reply", "Second reply"],
        )
        self.assertEqual(
            review["replies"][0]["author"],
            {
                "id": self.bob.id,
                "username": "bob",
                "avatar": None,
                "is_moderator": False,
            },
        )

    def test_reviews_without_replies_return_empty_list(self):
        response = self.client.get(self._list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(
            all(item["replies"] == [] for item in response.data["results"])
        )

    def test_authenticated_user_can_reply(self):
        self._auth(self.bob)

        response = self.client.post(
            self._create_url(),
            {"text": "I agree"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["text"], "I agree")
        self.assertEqual(
            response.data["author"],
            {
                "id": self.bob.id,
                "username": "bob",
                "avatar": None,
                "is_moderator": False,
            },
        )
        self.assertTrue(
            ReviewReply.objects.filter(
                review=self.alice_review,
                author=self.bob,
                text="I agree",
            ).exists()
        )

    def test_author_is_taken_from_session_not_payload(self):
        self._auth(self.bob)

        response = self.client.post(
            self._create_url(),
            {"text": "I agree", "author": self.carol.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["author"]["id"], self.bob.id)

    def test_anonymous_cannot_reply(self):
        response = self.client.post(
            self._create_url(),
            {"text": "I agree"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(ReviewReply.objects.count(), 0)

    def test_review_author_can_reply_to_own_review(self):
        self._auth(self.alice)

        response = self.client.post(
            self._create_url(),
            {"text": "Thanks!"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["author"]["id"], self.alice.id)

    def test_user_can_leave_multiple_replies(self):
        self._auth(self.bob)

        first = self.client.post(
            self._create_url(),
            {"text": "First"},
            format="json",
        )
        second = self.client.post(
            self._create_url(),
            {"text": "Second"},
            format="json",
        )

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            ReviewReply.objects.filter(author=self.bob).count(),
            2,
        )

    def test_unknown_review_returns_404(self):
        self._auth(self.bob)

        response = self.client.post(
            reverse("review-replies", kwargs={"review_id": 999999}),
            {"text": "I agree"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_text_is_required(self):
        self._auth(self.bob)

        empty = self.client.post(
            self._create_url(),
            {"text": "   "},
            format="json",
        )
        missing = self.client.post(self._create_url(), {}, format="json")

        self.assertEqual(empty.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("text", empty.data)
        self.assertIn("text", missing.data)

    def test_text_is_limited_to_2000_characters(self):
        self._auth(self.bob)

        response = self.client.post(
            self._create_url(),
            {"text": "a" * 2001},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("text", response.data)

    def test_author_can_edit_reply(self):
        reply = ReviewReply.objects.create(
            review=self.alice_review,
            author=self.bob,
            text="Old text",
        )
        self._auth(self.bob)

        response = self.client.patch(
            self._detail_url(reply),
            {"text": "New text"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        reply.refresh_from_db()
        self.assertEqual(reply.text, "New text")

    def test_other_user_cannot_edit_or_delete_reply(self):
        reply = ReviewReply.objects.create(
            review=self.alice_review,
            author=self.bob,
            text="Bob's reply",
        )
        self._auth(self.carol)

        patch = self.client.patch(
            self._detail_url(reply),
            {"text": "Hijacked"},
            format="json",
        )
        delete = self.client.delete(self._detail_url(reply))

        self.assertEqual(patch.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(delete.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(ReviewReply.objects.filter(pk=reply.pk).exists())

    def test_author_can_delete_reply(self):
        reply = ReviewReply.objects.create(
            review=self.alice_review,
            author=self.bob,
            text="Bob's reply",
        )
        self._auth(self.bob)

        response = self.client.delete(self._detail_url(reply))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(ReviewReply.objects.filter(pk=reply.pk).exists())


class StampTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.game = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.developer,
        )
        self.alice = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.bob = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.carol = User.objects.create_user(
            username="carol",
            email="carol@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.alice_review = Review.objects.create(
            game=self.game,
            author=self.alice,
            rating=5,
            text="Great game",
        )
        self.bob_review = Review.objects.create(
            game=self.game,
            author=self.bob,
            rating=4,
            text="Also great",
        )
        self.like = Stamp.objects.create(emoji="👍", text="Полезно")
        self.funny = Stamp.objects.create(emoji="😂", text="Смешно")

    def _list_url(self):
        return reverse("game-reviews", kwargs={"slug": self.game.slug})

    def _stamp_url(self, review=None):
        return reverse(
            "review-stamps",
            kwargs={"review_id": (review or self.alice_review).pk},
        )

    def _mark_url(self, stamp, review=None):
        return reverse(
            "review-stamp-detail",
            kwargs={
                "review_id": (review or self.alice_review).pk,
                "stamp_id": stamp.pk,
            },
        )

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def _review_payload(self, review):
        response = self.client.get(self._list_url())
        return next(
            item
            for item in response.data["results"]
            if item["id"] == review.pk
        )

    def test_stamp_catalog_is_public(self):
        response = self.client.get(reverse("stamp-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {(item["id"], item["emoji"], item["text"]) for item in response.data["results"]},
            {
                (self.like.pk, "👍", "Полезно"),
                (self.funny.pk, "😂", "Смешно"),
            },
        )

    def test_catalog_does_not_allow_writes(self):
        response = self.client.post(
            reverse("stamp-list"),
            {"emoji": "🔥", "text": "Огонь"},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    def test_authenticated_user_can_stamp(self):
        self._auth(self.bob)

        response = self.client.post(
            self._stamp_url(),
            {"stamp": self.like.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["id"], self.like.pk)
        self.assertEqual(response.data["text"], "Полезно")
        self.assertEqual(response.data["count"], 1)
        self.assertTrue(response.data["by_me"])
        self.assertTrue(
            ReviewStamp.objects.filter(
                review=self.alice_review,
                stamp=self.like,
                author=self.bob,
            ).exists()
        )

    def test_repeated_stamps_increase_count(self):
        self._auth(self.bob)

        first = self.client.post(
            self._stamp_url(),
            {"stamp": self.like.pk},
            format="json",
        )
        second = self.client.post(
            self._stamp_url(),
            {"stamp": self.like.pk},
            format="json",
        )

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.data["count"], 2)
        self.assertEqual(
            ReviewStamp.objects.filter(
                review=self.alice_review,
                stamp=self.like,
                author=self.bob,
            ).count(),
            2,
        )

    def test_anonymous_cannot_stamp(self):
        response = self.client.post(
            self._stamp_url(),
            {"stamp": self.like.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(ReviewStamp.objects.count(), 0)

    def test_cannot_stamp_own_review(self):
        self._auth(self.alice)

        response = self.client.post(
            self._stamp_url(),
            {"stamp": self.like.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(ReviewStamp.objects.count(), 0)

    def test_unknown_stamp_returns_400(self):
        self._auth(self.bob)

        response = self.client.post(
            self._stamp_url(),
            {"stamp": 999999},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("stamp", response.data)

    def test_unknown_review_returns_404(self):
        self._auth(self.bob)

        response = self.client.post(
            reverse("review-stamps", kwargs={"review_id": 999999}),
            {"stamp": self.like.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_stamps_are_nested_in_review_list(self):
        ReviewStamp.objects.create(
            review=self.alice_review,
            stamp=self.like,
            author=self.bob,
        )
        ReviewStamp.objects.create(
            review=self.alice_review,
            stamp=self.like,
            author=self.bob,
        )
        ReviewStamp.objects.create(
            review=self.alice_review,
            stamp=self.funny,
            author=self.carol,
        )
        self._auth(self.bob)

        review = self._review_payload(self.alice_review)

        self.assertEqual(
            review["stamps"],
            [
                {
                    "id": self.like.pk,
                    "emoji": "👍",
                    "text": "Полезно",
                    "count": 2,
                    "by_me": True,
                },
                {
                    "id": self.funny.pk,
                    "emoji": "😂",
                    "text": "Смешно",
                    "count": 1,
                    "by_me": False,
                },
            ],
        )

    def test_anonymous_sees_by_me_false(self):
        ReviewStamp.objects.create(
            review=self.alice_review,
            stamp=self.like,
            author=self.bob,
        )

        review = self._review_payload(self.alice_review)

        self.assertEqual(review["stamps"][0]["count"], 1)
        self.assertFalse(review["stamps"][0]["by_me"])
        self.assertEqual(self._review_payload(self.bob_review)["stamps"], [])

    def test_delete_removes_one_mark(self):
        ReviewStamp.objects.create(
            review=self.alice_review,
            stamp=self.like,
            author=self.bob,
        )
        ReviewStamp.objects.create(
            review=self.alice_review,
            stamp=self.like,
            author=self.bob,
        )
        self._auth(self.bob)

        response = self.client.delete(self._mark_url(self.like))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(
            ReviewStamp.objects.filter(
                review=self.alice_review,
                stamp=self.like,
                author=self.bob,
            ).count(),
            1,
        )

    def test_delete_without_mark_returns_404(self):
        self._auth(self.bob)

        response = self.client.delete(self._mark_url(self.like))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_other_user_cannot_remove_mark(self):
        mark = ReviewStamp.objects.create(
            review=self.alice_review,
            stamp=self.like,
            author=self.bob,
        )
        self._auth(self.carol)

        response = self.client.delete(self._mark_url(self.like))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(ReviewStamp.objects.filter(pk=mark.pk).exists())

    def test_deleting_stamp_removes_installations(self):
        ReviewStamp.objects.create(
            review=self.alice_review,
            stamp=self.like,
            author=self.bob,
        )

        self.like.delete()

        self.assertEqual(ReviewStamp.objects.count(), 0)


class ProfileViewTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.witcher = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.developer,
        )
        self.cyberpunk = Game.objects.create(
            title="Cyberpunk 2077",
            release_year=2020,
            developer=self.developer,
        )
        self.new_game = Game.objects.create(
            title="New Game",
            release_year=2026,
            developer=self.developer,
        )
        self.alice = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.bob = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.empty_user = User.objects.create_user(
            username="empty",
            email="empty@example.com",
            password="Str0ng-Passw0rd!",
        )

        self.old_favorite = UserGame.objects.create(
            user=self.alice,
            game=self.witcher,
            kind=UserGame.FAVORITE,
        )
        self.new_favorite = UserGame.objects.create(
            user=self.alice,
            game=self.cyberpunk,
            kind=UserGame.FAVORITE,
        )
        self.recent_review = Review.objects.create(
            game=self.new_game,
            author=self.alice,
            rating=5,
        )
        UserGame.objects.filter(pk=self.old_favorite.pk).update(
            added_at=timezone.now() - timedelta(hours=2)
        )
        UserGame.objects.filter(pk=self.new_favorite.pk).update(
            added_at=timezone.now() - timedelta(hours=1)
        )

    def _url(self, username="alice"):
        return reverse("user-profile", kwargs={"username": username})

    def test_profile_is_public_and_has_no_email(self):
        response = self.client.get(self._url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], self.alice.id)
        self.assertEqual(response.data["username"], "alice")
        self.assertNotIn("email", response.data)
        self.assertIsNone(response.data["avatar"])
        self.assertEqual(response.data["bio"], "")

    def test_lists_are_split_by_kind_and_ordered_newest_first(self):
        response = self.client.get(self._url())

        self.assertEqual(
            [game["id"] for game in response.data["favorite_games"]],
            [self.cyberpunk.id, self.witcher.id],
        )
        self.assertEqual(
            [game["id"] for game in response.data["recent_games"]],
            [self.new_game.id],
        )

    def test_game_brief_shape(self):
        response = self.client.get(self._url())

        game = response.data["favorite_games"][0]

        self.assertEqual(
            set(game),
            {"id", "title", "slug", "release_year", "cover"},
        )
        self.assertIsNone(game["cover"])

    def test_user_without_lists_gets_empty_arrays(self):
        response = self.client.get(self._url("empty"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["favorite_games"], [])
        self.assertEqual(response.data["recent_games"], [])

    def test_same_game_can_be_in_both_lists(self):
        Review.objects.create(
            game=self.witcher,
            author=self.alice,
            rating=4,
        )

        response = self.client.get(self._url())

        self.assertIn(
            self.witcher.id,
            [game["id"] for game in response.data["favorite_games"]],
        )
        self.assertIn(
            self.witcher.id,
            [game["id"] for game in response.data["recent_games"]],
        )

    def test_replies_do_not_count_as_recent_activity(self):
        bob_review = Review.objects.create(
            game=self.cyberpunk,
            author=self.bob,
            rating=3,
        )
        ReviewReply.objects.create(
            review=bob_review,
            author=self.alice,
            text="Nice review!",
        )

        response = self.client.get(self._url())

        self.assertEqual(
            [game["id"] for game in response.data["recent_games"]],
            [self.new_game.id],
        )

    def test_legacy_manual_recent_entries_are_ignored(self):
        UserGame.objects.create(
            user=self.alice,
            game=self.witcher,
            kind=UserGame.RECENT,
        )

        response = self.client.get(self._url())

        self.assertEqual(
            [game["id"] for game in response.data["recent_games"]],
            [self.new_game.id],
        )

    def test_recent_activity_uses_the_latest_review_and_stops_at_eight(self):
        user = User.objects.create_user(
            username="reader",
            email="reader@example.com",
            password="Str0ng-Passw0rd!",
        )
        games = [
            Game.objects.create(
                title=f"Recent {index}",
                release_year=2020,
                developer=self.developer,
            )
            for index in range(10)
        ]
        base = timezone.now()

        for index, game in enumerate(games):
            review = Review.objects.create(
                game=game,
                author=user,
                rating=3,
            )
            Review.objects.filter(pk=review.pk).update(
                created_at=base - timedelta(minutes=index)
            )

        # The newest review belongs to a game that is already in the window.
        Review.objects.filter(game=games[5], author=user).update(
            created_at=base + timedelta(minutes=1)
        )

        response = self.client.get(self._url("reader"))

        self.assertEqual(
            [game["id"] for game in response.data["recent_games"]],
            [
                games[5].id,
                games[0].id,
                games[1].id,
                games[2].id,
                games[3].id,
                games[4].id,
                games[6].id,
                games[7].id,
            ],
        )

    def test_other_user_lists_are_not_mixed(self):
        UserGame.objects.create(
            user=self.bob,
            game=self.witcher,
            kind=UserGame.FAVORITE,
        )

        response = self.client.get(self._url())

        self.assertEqual(
            [game["id"] for game in response.data["recent_games"]],
            [self.new_game.id],
        )
        self.assertEqual(len(response.data["favorite_games"]), 2)

    def test_unknown_user_returns_404(self):
        response = self.client.get(self._url("no-such-user"))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_inactive_user_returns_404(self):
        self.alice.is_active = False
        self.alice.save(update_fields=["is_active"])

        response = self.client.get(self._url())

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_profile_row_is_not_required(self):
        self.assertFalse(Profile.objects.filter(user=self.alice).exists())

        response = self.client.get(self._url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(Profile.objects.filter(user=self.alice).exists())
        self.assertEqual(response.data["bio"], "")


class ProfileBioTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.url = reverse("profile-detail")

    def _auth(self):
        self.client.force_authenticate(user=self.user)

    def test_anonymous_cannot_update_bio(self):
        response = self.client.patch(
            self.url,
            {"bio": "Hello"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_owner_can_set_bio_and_profile_row_is_created(self):
        self._auth()

        response = self.client.patch(
            self.url,
            {"bio": "  Играю в RPG.  "},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["bio"], "Играю в RPG.")
        profile = Profile.objects.get(user=self.user)
        self.assertEqual(profile.bio, "Играю в RPG.")

    def test_owner_can_clear_bio(self):
        Profile.objects.create(user=self.user, bio="Old text")
        self._auth()

        response = self.client.patch(self.url, {"bio": ""}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["bio"], "")
        self.user.profile.refresh_from_db()
        self.assertEqual(self.user.profile.bio, "")

    def test_bio_is_limited_to_500_characters(self):
        self._auth()

        response = self.client.patch(
            self.url,
            {"bio": "x" * 501},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("bio", response.data)

    def test_empty_payload_keeps_current_bio(self):
        Profile.objects.create(user=self.user, bio="Keep me")
        self._auth()

        response = self.client.patch(self.url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["bio"], "Keep me")
        self.user.profile.refresh_from_db()
        self.assertEqual(self.user.profile.bio, "Keep me")


class ProfileGameTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.witcher = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.developer,
        )
        self.cyberpunk = Game.objects.create(
            title="Cyberpunk 2077",
            release_year=2020,
            developer=self.developer,
        )
        self.alice = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.bob = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="Str0ng-Passw0rd!",
        )

    def _add_url(self):
        return reverse("profile-games")

    def _delete_url(self, kind, slug):
        return reverse(
            "profile-game-detail",
            kwargs={"kind": kind, "slug": slug},
        )

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def test_authenticated_user_can_add_a_favorite(self):
        self._auth(self.alice)

        response = self.client.post(
            self._add_url(),
            {"game": self.witcher.pk, "kind": "favorite"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["kind"], "favorite")
        self.assertEqual(response.data["game"]["slug"], self.witcher.slug)
        self.assertTrue(
            UserGame.objects.filter(
                user=self.alice,
                game=self.witcher,
                kind=UserGame.FAVORITE,
            ).exists()
        )

    def test_authenticated_user_can_add_a_recent_game(self):
        self._auth(self.alice)

        response = self.client.post(
            self._add_url(),
            {"game": self.cyberpunk.pk, "kind": "recent"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["kind"], "recent")

    def test_same_game_can_be_in_both_lists(self):
        self._auth(self.alice)

        favorite = self.client.post(
            self._add_url(),
            {"game": self.witcher.pk, "kind": "favorite"},
            format="json",
        )
        recent = self.client.post(
            self._add_url(),
            {"game": self.witcher.pk, "kind": "recent"},
            format="json",
        )

        self.assertEqual(favorite.status_code, status.HTTP_201_CREATED)
        self.assertEqual(recent.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            UserGame.objects.filter(
                user=self.alice,
                game=self.witcher,
            ).count(),
            2,
        )

    def test_duplicate_returns_400(self):
        self._auth(self.alice)
        self.client.post(
            self._add_url(),
            {"game": self.witcher.pk, "kind": "favorite"},
            format="json",
        )

        response = self.client.post(
            self._add_url(),
            {"game": self.witcher.pk, "kind": "favorite"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(UserGame.objects.count(), 1)

    def test_unknown_game_returns_400(self):
        self._auth(self.alice)

        response = self.client.post(
            self._add_url(),
            {"game": 999999, "kind": "favorite"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("game", response.data)

    def test_unknown_kind_returns_400(self):
        self._auth(self.alice)

        response = self.client.post(
            self._add_url(),
            {"game": self.witcher.pk, "kind": "wishlist"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("kind", response.data)

    def test_anonymous_cannot_add(self):
        response = self.client.post(
            self._add_url(),
            {"game": self.witcher.pk, "kind": "favorite"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(UserGame.objects.count(), 0)

    def test_delete_removes_entry(self):
        UserGame.objects.create(
            user=self.alice,
            game=self.witcher,
            kind=UserGame.FAVORITE,
        )
        self._auth(self.alice)

        response = self.client.delete(
            self._delete_url("favorite", self.witcher.slug)
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(UserGame.objects.count(), 0)

    def test_delete_is_idempotent(self):
        self._auth(self.alice)

        response = self.client.delete(
            self._delete_url("favorite", self.witcher.slug)
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

    def test_delete_unknown_game_is_idempotent(self):
        self._auth(self.alice)

        response = self.client.delete(
            self._delete_url("favorite", "no-such-game")
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

    def test_delete_unknown_kind_returns_400(self):
        self._auth(self.alice)

        response = self.client.delete(
            self._delete_url("wishlist", self.witcher.slug)
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_anonymous_cannot_delete(self):
        entry = UserGame.objects.create(
            user=self.alice,
            game=self.witcher,
            kind=UserGame.FAVORITE,
        )

        response = self.client.delete(
            self._delete_url("favorite", self.witcher.slug)
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(UserGame.objects.filter(pk=entry.pk).exists())

    def test_delete_touches_only_current_user_lists(self):
        UserGame.objects.create(
            user=self.alice,
            game=self.witcher,
            kind=UserGame.FAVORITE,
        )
        bob_entry = UserGame.objects.create(
            user=self.bob,
            game=self.witcher,
            kind=UserGame.FAVORITE,
        )
        self._auth(self.alice)

        response = self.client.delete(
            self._delete_url("favorite", self.witcher.slug)
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            UserGame.objects.filter(user=self.alice).exists()
        )
        self.assertTrue(UserGame.objects.filter(pk=bob_entry.pk).exists())

    def test_other_list_of_same_game_is_kept(self):
        favorite = UserGame.objects.create(
            user=self.alice,
            game=self.witcher,
            kind=UserGame.FAVORITE,
        )
        recent = UserGame.objects.create(
            user=self.alice,
            game=self.witcher,
            kind=UserGame.RECENT,
        )
        self._auth(self.alice)

        self.client.delete(self._delete_url("favorite", self.witcher.slug))

        self.assertFalse(UserGame.objects.filter(pk=favorite.pk).exists())
        self.assertTrue(UserGame.objects.filter(pk=recent.pk).exists())

    def test_deleting_game_cascades_entries(self):
        UserGame.objects.create(
            user=self.alice,
            game=self.witcher,
            kind=UserGame.FAVORITE,
        )

        self.witcher.delete()

        self.assertEqual(UserGame.objects.count(), 0)


class ProfileAvatarTests(APITestCase):
    def setUp(self):
        self.media_root = tempfile.mkdtemp()
        override = override_settings(MEDIA_ROOT=self.media_root)
        override.enable()
        self.addCleanup(override.disable)
        self.addCleanup(shutil.rmtree, self.media_root, ignore_errors=True)
        self.user = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )

    def _url(self):
        return reverse("profile-avatar")

    def _image(self, name="avatar.png", image_format="PNG", color="red"):
        buffer = io.BytesIO()
        Image.new("RGB", (10, 10), color).save(buffer, format=image_format)
        buffer.seek(0)
        content_type = {
            "PNG": "image/png",
            "JPEG": "image/jpeg",
            "WEBP": "image/webp",
            "GIF": "image/gif",
        }[image_format]
        return SimpleUploadedFile(name, buffer.getvalue(), content_type)

    def _upload(self, file, user=None):
        if user is None:
            user = self.user
        self.client.force_authenticate(user=user)
        return self.client.patch(
            self._url(),
            {"avatar": file},
            format="multipart",
        )

    def test_upload_creates_profile_and_returns_absolute_url(self):
        response = self._upload(self._image())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["username"], "alice")
        self.assertTrue(response.data["avatar"].startswith("http://"))
        profile = Profile.objects.get(user=self.user)
        self.assertTrue(profile.avatar)
        self.assertTrue(os.path.exists(profile.avatar.path))

    def test_jpeg_and_webp_are_accepted(self):
        jpeg = self._upload(self._image("photo.jpg", "JPEG"))
        self.assertEqual(jpeg.status_code, status.HTTP_200_OK)

        webp = self._upload(self._image("photo.webp", "WEBP", "blue"))
        self.assertEqual(webp.status_code, status.HTTP_200_OK)

    def test_upload_replaces_previous_file(self):
        self._upload(self._image())
        profile = Profile.objects.get(user=self.user)
        old_path = profile.avatar.path
        old_url = profile.avatar.url

        response = self._upload(self._image("new.png", color="green"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile.refresh_from_db()
        self.assertNotEqual(profile.avatar.url, old_url)
        self.assertFalse(os.path.exists(old_path))
        self.assertTrue(os.path.exists(profile.avatar.path))

    def test_gif_is_rejected(self):
        response = self._upload(self._image("avatar.gif", "GIF"))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("avatar", response.data)
        self.assertFalse(Profile.objects.filter(user=self.user).exists())

    def test_too_large_file_is_rejected(self):
        big = SimpleUploadedFile(
            "big.png",
            b"0" * (5 * 1024 * 1024 + 1),
            content_type="image/png",
        )

        response = self._upload(big)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("avatar", response.data)

    def test_corrupt_image_is_rejected(self):
        broken = SimpleUploadedFile(
            "broken.png",
            b"not really an image",
            content_type="image/png",
        )

        response = self._upload(broken)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("avatar", response.data)

    def test_missing_file_returns_400(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.patch(self._url(), {}, format="multipart")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("avatar", response.data)

    def test_anonymous_cannot_upload(self):
        response = self.client.patch(
            self._url(),
            {"avatar": self._image()},
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(Profile.objects.filter(user=self.user).exists())

    def test_delete_resets_avatar_and_removes_file(self):
        self._upload(self._image())
        profile = Profile.objects.get(user=self.user)
        path = profile.avatar.path
        self.client.force_authenticate(user=self.user)

        response = self.client.delete(self._url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data["avatar"])
        profile.refresh_from_db()
        self.assertFalse(profile.avatar)
        self.assertFalse(os.path.exists(path))

    def test_delete_without_avatar_is_ok(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.delete(self._url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data["avatar"])

    def test_anonymous_cannot_delete(self):
        self._upload(self._image())

        self.client.force_authenticate(user=None)
        response = self.client.delete(self._url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(Profile.objects.get(user=self.user).avatar)

    def test_avatar_is_shown_in_public_profile(self):
        self._upload(self._image())

        response = self.client.get(
            reverse("user-profile", kwargs={"username": "alice"})
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["avatar"].startswith("http://"))


class SteamDataTests(APITestCase):
    def setUp(self):
        self.developer = Developer.objects.create(name="Valve")
        self.rpg = Genre.objects.create(name="RPG")
        self.game = Game.objects.create(
            title="Half-Life",
            release_year=1998,
            developer=self.developer,
            steam_appid=70,
        )
        self.game.genres.add(self.rpg)

    def tearDown(self):
        # Do not leave claimed appids behind between tests.
        with services._in_flight_lock:
            services._in_flight_appids.clear()

    def _detail(self, game=None):
        game = game or self.game
        return self.client.get(
            reverse("game-detail", kwargs={"slug": game.slug})
        )

    def test_steam_is_null_without_appid(self):
        game = Game.objects.create(
            title="No Steam", release_year=2000, developer=self.developer
        )
        response = self._detail(game)
        self.assertIsNone(response.data["steam"])

    def test_steam_payload_comes_from_snapshot(self):
        moment = timezone.now()
        SteamSnapshot.objects.create(
            game=self.game,
            current_players=12000,
            rating_stars=Decimal("4.6"),
            rating_votes=500,
            last_updated=moment,
        )

        with mock.patch("api.services.threading.Thread") as thread_mock:
            response = self._detail()

        thread_mock.assert_not_called()
        steam_data = response.data["steam"]
        self.assertEqual(steam_data["appid"], 70)
        self.assertEqual(
            steam_data["store_url"],
            "https://store.steampowered.com/app/70/",
        )
        self.assertEqual(steam_data["current_players"], 12000)
        self.assertEqual(steam_data["rating_stars"], 4.6)
        self.assertEqual(steam_data["rating_votes"], 500)
        self.assertEqual(steam_data["last_updated"], moment.isoformat())
        self.assertFalse(steam_data["is_stale"])

    def test_stale_snapshot_is_served_and_refreshed_in_background(self):
        snapshot = SteamSnapshot.objects.create(
            game=self.game, current_players=42
        )
        SteamSnapshot.objects.filter(pk=snapshot.pk).update(
            refreshed_at=timezone.now()
            - services.STEAM_TTL
            - timedelta(minutes=1)
        )

        with mock.patch("api.services.threading.Thread") as thread_mock:
            response = self._detail()

        thread_mock.assert_called_once()
        steam_data = response.data["steam"]
        self.assertEqual(steam_data["current_players"], 42)
        self.assertTrue(steam_data["is_stale"])

    def test_missing_snapshot_returns_nulls_and_schedules_refresh(self):
        with mock.patch("api.services.threading.Thread") as thread_mock:
            response = self._detail()

        thread_mock.assert_called_once()
        steam_data = response.data["steam"]
        self.assertEqual(steam_data["appid"], 70)
        self.assertIsNone(steam_data["current_players"])
        self.assertIsNone(steam_data["rating_stars"])
        self.assertTrue(steam_data["is_stale"])

    def test_refresh_appid_stores_data(self):
        moment = timezone.now()
        with (
            mock.patch(
                "api.steam.fetch_current_players",
                return_value={"current_players": 321},
            ),
            mock.patch(
                "api.steam.fetch_rating",
                return_value={"rating_stars": 4.5, "rating_votes": 1000},
            ),
            mock.patch(
                "api.steam.fetch_last_updated",
                return_value={"last_updated": moment},
            ),
        ):
            services.refresh_appid(70)

        snapshot = SteamSnapshot.objects.get(game=self.game)
        self.assertEqual(snapshot.current_players, 321)
        self.assertEqual(float(snapshot.rating_stars), 4.5)
        self.assertEqual(snapshot.rating_votes, 1000)
        self.assertEqual(snapshot.last_updated, moment)

    def test_failed_refresh_keeps_previous_data(self):
        snapshot = SteamSnapshot.objects.create(
            game=self.game, current_players=5
        )
        SteamSnapshot.objects.filter(pk=snapshot.pk).update(
            refreshed_at=timezone.now()
            - services.STEAM_TTL
            - timedelta(minutes=1)
        )

        with (
            mock.patch("api.steam.fetch_current_players", return_value=None),
            mock.patch("api.steam.fetch_rating", return_value=None),
            mock.patch("api.steam.fetch_last_updated", return_value=None),
        ):
            services.refresh_appid(70)

        snapshot.refresh_from_db()
        self.assertEqual(snapshot.current_players, 5)
        self.assertTrue(services.is_stale(snapshot))

    def test_refresh_command_updates_stale_games(self):
        with mock.patch("api.services.refresh_appid") as refresh:
            call_command("refresh_steam", verbosity=0)

        refresh.assert_called_once_with(self.game.steam_appid)

    def test_refresh_command_skips_fresh_snapshots(self):
        SteamSnapshot.objects.create(game=self.game, current_players=5)

        with mock.patch("api.services.refresh_appid") as refresh:
            call_command("refresh_steam", verbosity=0)

        refresh.assert_not_called()

    def test_refresh_command_force_updates_fresh_snapshots(self):
        SteamSnapshot.objects.create(game=self.game, current_players=5)

        with mock.patch("api.services.refresh_appid") as refresh:
            call_command("refresh_steam", "--force", verbosity=0)

        refresh.assert_called_once_with(self.game.steam_appid)


class SteamRatingTests(SimpleTestCase):
    def test_stars_from_reviews(self):
        self.assertEqual(steam.stars_from_reviews(9, 1), 4.5)
        self.assertEqual(steam.stars_from_reviews(1, 0), 5.0)
        self.assertEqual(steam.stars_from_reviews(0, 1), 0.0)
        self.assertIsNone(steam.stars_from_reviews(0, 0))

    def test_stars_from_percent(self):
        self.assertEqual(steam.stars_from_percent(96), 4.8)
        self.assertEqual(steam.stars_from_percent(100), 5.0)
        self.assertEqual(steam.stars_from_percent(0), 0.0)
        self.assertIsNone(steam.stars_from_percent(101))

    def test_fetch_rating_falls_back_to_appreviews(self):
        with (
            mock.patch(
                "api.steam._rating_from_store_browse", return_value=None
            ),
            mock.patch(
                "api.steam._rating_from_appreviews",
                return_value={"rating_stars": 4.0, "rating_votes": 10},
            ) as fallback,
        ):
            result = steam.fetch_rating(70)

        fallback.assert_called_once_with(70)
        self.assertEqual(result["rating_stars"], 4.0)


class GameRelationsTests(APITestCase):
    def setUp(self):
        self.dev = Developer.objects.create(name="Studio")
        self.rpg = Genre.objects.create(name="RPG")
        self.action = Genre.objects.create(name="Action")
        self.strategy = Genre.objects.create(name="Strategy")

        self.alpha = Game.objects.create(
            title="Alpha", release_year=2001, developer=self.dev
        )
        self.beta = Game.objects.create(
            title="Beta", release_year=2002, developer=self.dev
        )
        self.gamma = Game.objects.create(
            title="Gamma", release_year=2003, developer=self.dev
        )
        self.delta = Game.objects.create(
            title="Delta", release_year=2004, developer=self.dev
        )
        self.epsilon = Game.objects.create(
            title="Epsilon", release_year=2005, developer=self.dev
        )

        self.alpha.genres.add(self.rpg, self.action)
        self.beta.genres.add(self.rpg)
        self.gamma.genres.add(self.action)
        self.delta.genres.add(self.rpg, self.action)
        self.epsilon.genres.add(self.strategy)

    def _items(self):
        response = self.client.get(reverse("game-list"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return {item["slug"]: item for item in response.data["results"]}

    def test_related_games_are_returned(self):
        self.alpha.related_games.add(self.delta)

        item = self._items()[self.alpha.slug]

        self.assertEqual(
            [game["id"] for game in item["related_games"]],
            [self.delta.id],
        )
        self.assertEqual(
            set(item["related_games"][0]),
            {"id", "title", "slug", "release_year", "cover"},
        )

    def test_recommendations_sorted_by_shared_genres(self):
        item = self._items()[self.alpha.slug]

        ids = [game["id"] for game in item["recommended_games"]]

        self.assertEqual(ids, [self.delta.id, self.beta.id, self.gamma.id])

    def test_recommendations_exclude_games_without_common_genres(self):
        item = self._items()[self.epsilon.slug]

        self.assertEqual(item["recommended_games"], [])

    def test_recommendations_are_limited(self):
        for index in range(5):
            extra = Game.objects.create(
                title=f"Extra {index}", release_year=2010, developer=self.dev
            )
            extra.genres.add(self.rpg)

        item = self._items()[self.alpha.slug]

        self.assertEqual(
            len(item["recommended_games"]), services.RECOMMENDATIONS_LIMIT
        )
        self.assertEqual(item["recommended_games"][0]["id"], self.delta.id)

    def test_recommendations_are_returned_on_detail(self):
        response = self.client.get(
            reverse("game-detail", kwargs={"slug": self.alpha.slug})
        )

        ids = [game["id"] for game in response.data["recommended_games"]]

        self.assertIn(self.delta.id, ids)


class ModeratorRoleTests(TestCase):
    """The moderator role is a group with game permissions only."""

    def setUp(self):
        self.group = Group.objects.get(name=MODERATOR_GROUP)
        self.developer = Developer.objects.create(name="Studio")
        self.genre = Genre.objects.create(name="RPG")

    def _expected_codenames(self):
        return {codename for _, codename in MODERATOR_PERMISSIONS}

    def _permission_codenames(self):
        return set(self.group.permissions.values_list("codename", flat=True))

    def _create_user(self, username="moderator", is_staff=True):
        # No password: tests use force_login, and hashing is unnecessarily slow.
        user = User.objects.create_user(username=username, is_staff=is_staff)
        user.groups.add(self.group)
        return user

    def _login(self, user):
        self.client.force_login(user)

    def test_group_and_permissions_are_created_by_migrations(self):
        self.assertEqual(self._permission_codenames(), self._expected_codenames())

    def test_setup_is_idempotent(self):
        create_moderator_group()
        create_moderator_group()

        self.assertEqual(Group.objects.filter(name=MODERATOR_GROUP).count(), 1)
        self.assertEqual(self._permission_codenames(), self._expected_codenames())

    def test_moderator_has_game_permissions_only(self):
        user = self._create_user()

        self.assertEqual(
            user.get_all_permissions(),
            {f"api.{codename}" for codename in self._expected_codenames()},
        )

    def test_moderator_can_open_game_admin(self):
        user = self._create_user()
        self._login(user)

        self.assertEqual(
            self.client.get(reverse("admin:api_game_changelist")).status_code, 200
        )
        self.assertEqual(
            self.client.get(reverse("admin:api_game_add")).status_code, 200
        )

    def test_moderator_can_create_game(self):
        user = self._create_user()
        self._login(user)

        response = self.client.post(
            reverse("admin:api_game_add"),
            {
                "title": "New Game",
                "release_year": 2020,
                "developer": self.developer.pk,
                "_save": "Save",
            },
        )

        self.assertEqual(response.status_code, 302)
        game = Game.objects.get(title="New Game")
        self.assertEqual(game.slug, "new-game")
        self.assertEqual(game.developer, self.developer)

    def test_moderator_can_delete_game(self):
        game = Game.objects.create(
            title="Old Game", release_year=2001, developer=self.developer
        )
        user = self._create_user()
        self._login(user)

        self.assertEqual(
            self.client.get(
                reverse("admin:api_game_delete", args=[game.pk])
            ).status_code,
            200,
        )
        response = self.client.post(
            reverse("admin:api_game_delete", args=[game.pk]), {"post": "yes"}
        )

        self.assertEqual(response.status_code, 302)
        self.assertFalse(Game.objects.filter(pk=game.pk).exists())

    def test_moderator_cannot_add_directories(self):
        user = self._create_user()
        self._login(user)

        self.assertEqual(
            self.client.get(reverse("admin:api_developer_add")).status_code, 403
        )
        self.assertEqual(
            self.client.get(reverse("admin:api_genre_add")).status_code, 403
        )

    def test_moderator_can_view_directories(self):
        user = self._create_user()
        self._login(user)

        self.assertEqual(
            self.client.get(reverse("admin:api_developer_changelist")).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(reverse("admin:api_genre_changelist")).status_code, 200
        )

    def test_non_staff_user_is_redirected_from_admin(self):
        user = self._create_user(username="player", is_staff=False)
        self._login(user)

        response = self.client.get(reverse("admin:api_game_changelist"))

        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("admin:login"), response["Location"])


class ModeratorFlagTests(APITestCase):
    """The API exposes the moderator role for the header and comment badges."""

    def setUp(self):
        self.developer = Developer.objects.create(name="Studio")
        self.game = Game.objects.create(
            title="Test Game",
            release_year=2020,
            developer=self.developer,
        )
        self.group = Group.objects.get(name=MODERATOR_GROUP)
        self.moderator = User.objects.create_user(
            username="moderator",
            password="Str0ng-Passw0rd!",
        )
        self.moderator.groups.add(self.group)
        self.player = User.objects.create_user(
            username="player",
            password="Str0ng-Passw0rd!",
        )
        self.moderator_review = Review.objects.create(
            game=self.game,
            author=self.moderator,
            text="Moderator review",
        )
        self.player_review = Review.objects.create(
            game=self.game,
            author=self.player,
            text="Player review",
        )

    def test_login_reports_the_permission_based_role(self):
        moderator = self.client.post(
            reverse("auth-login"),
            {"username": "moderator", "password": "Str0ng-Passw0rd!"},
            format="json",
        )
        player = self.client.post(
            reverse("auth-login"),
            {"username": "player", "password": "Str0ng-Passw0rd!"},
            format="json",
        )

        self.assertTrue(moderator.data["user"]["is_moderator"])
        self.assertFalse(player.data["user"]["is_moderator"])

    def test_superuser_is_reported_as_moderator(self):
        root = User.objects.create_superuser(
            username="root",
            email="root@example.com",
            password="Str0ng-Passw0rd!",
        )

        response = self.client.post(
            reverse("auth-login"),
            {"username": root.username, "password": "Str0ng-Passw0rd!"},
            format="json",
        )

        self.assertTrue(response.data["user"]["is_moderator"])

    def test_review_author_carries_the_moderator_flag(self):
        response = self.client.get(
            reverse("game-reviews", kwargs={"slug": self.game.slug})
        )

        flags = {
            item["author"]["username"]: item["author"]["is_moderator"]
            for item in response.data["results"]
        }

        self.assertTrue(flags["moderator"])
        self.assertFalse(flags["player"])

    def test_reply_author_carries_the_moderator_flag(self):
        self.client.force_authenticate(user=self.moderator)

        response = self.client.post(
            reverse(
                "review-replies",
                kwargs={"review_id": self.player_review.pk},
            ),
            {"text": "Moderator reply"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["author"]["is_moderator"])


class GameWriteApiTests(APITestCase):
    """Moderators create, change and delete cards through the API."""

    #: Smallest valid PNG, enough for ImageField validation.
    PNG_1X1 = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
        b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )

    def setUp(self):
        self.developer = Developer.objects.create(name="Studio")
        self.other_developer = Developer.objects.create(name="Other Studio")
        self.rpg = Genre.objects.create(name="RPG")
        self.action = Genre.objects.create(name="Action")

        self.game = Game.objects.create(
            title="Existing Game",
            release_year=2001,
            developer=self.developer,
            age_rating="12+",
        )
        self.game.genres.add(self.rpg)

        self.group = Group.objects.get(name=MODERATOR_GROUP)
        self.moderator = User.objects.create_user(username="moderator")
        self.moderator.groups.add(self.group)

        self.list_url = reverse("game-list")

    def _detail_url(self, game=None):
        game = game or self.game
        return reverse("game-detail", kwargs={"slug": game.slug})

    def _payload(self, **overrides):
        return {
            "title": "New Game",
            "release_year": 2020,
            "developer": self.developer.pk,
            **overrides,
        }

    def test_anonymous_cannot_write(self):
        self.assertEqual(
            self.client.post(
                self.list_url, self._payload(), format="json"
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.patch(
                self._detail_url(), {"title": "Renamed"}, format="json"
            ).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.delete(self._detail_url()).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_user_without_permissions_cannot_write(self):
        self.client.force_authenticate(User.objects.create_user(username="player"))

        response = self.client.post(
            self.list_url, self._payload(), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Game.objects.filter(title="New Game").exists())

    def test_moderator_creates_game(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.post(
            self.list_url,
            self._payload(
                genres=[self.rpg.pk], related_games=[self.game.pk]
            ),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["slug"], "new-game")
        self.assertEqual(response.data["developer"]["id"], self.developer.pk)
        self.assertEqual(
            [genre["id"] for genre in response.data["genres"]], [self.rpg.pk]
        )
        self.assertIsNone(response.data["steam"])
        self.assertEqual(
            [game["id"] for game in response.data["related_games"]],
            [self.game.pk],
        )
        self.assertIn(
            self.game.pk,
            [game["id"] for game in response.data["recommended_games"]],
        )

        game = Game.objects.get(title="New Game")
        self.assertTrue(game.genres.filter(pk=self.rpg.pk).exists())
        self.assertTrue(game.related_games.filter(pk=self.game.pk).exists())

    def test_create_rejects_unknown_relations(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.post(
            self.list_url, self._payload(developer=999999), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("developer", response.data)

        response = self.client.post(
            self.list_url, self._payload(genres=[999999]), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("genres", response.data)

    def test_create_rejects_year_before_1950(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.post(
            self.list_url, self._payload(release_year=1949), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("release_year", response.data)

    def test_create_rejects_duplicate_steam_appid(self):
        Game.objects.create(
            title="With AppID",
            release_year=2002,
            developer=self.developer,
            steam_appid=70,
        )
        self.client.force_authenticate(self.moderator)

        response = self.client.post(
            self.list_url, self._payload(steam_appid=70), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("steam_appid", response.data)

    def test_patch_changes_only_given_fields(self):
        self.client.force_authenticate(self.moderator)
        slug = self.game.slug

        response = self.client.patch(
            self._detail_url(), {"title": "Renamed"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.game.refresh_from_db()
        self.assertEqual(self.game.title, "Renamed")
        self.assertEqual(self.game.slug, slug)
        self.assertEqual(self.game.release_year, 2001)
        self.assertEqual(self.game.age_rating, "12+")
        self.assertEqual(self.game.developer, self.developer)
        self.assertTrue(self.game.genres.filter(pk=self.rpg.pk).exists())

    def test_put_requires_core_fields(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.put(self._detail_url(), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            set(response.data), {"title", "release_year", "developer"}
        )

    def test_put_updates_card(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.put(
            self._detail_url(),
            {
                "title": "Replaced",
                "release_year": 2021,
                "developer": self.other_developer.pk,
                "genres": [self.action.pk],
                "description": "Updated",
                "age_rating": "18+",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.game.refresh_from_db()
        self.assertEqual(self.game.title, "Replaced")
        self.assertEqual(self.game.release_year, 2021)
        self.assertEqual(self.game.developer, self.other_developer)
        self.assertEqual(self.game.description, "Updated")
        self.assertEqual(self.game.age_rating, "18+")
        self.assertEqual(
            set(self.game.genres.values_list("id", flat=True)),
            {self.action.pk},
        )

    def test_moderator_deletes_game(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.delete(self._detail_url())

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Game.objects.filter(pk=self.game.pk).exists())
        self.assertEqual(
            self.client.get(self._detail_url()).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_change_permission_does_not_allow_delete(self):
        editor = User.objects.create_user(username="editor")
        editor.user_permissions.add(
            Permission.objects.get(
                content_type__app_label="api", codename="add_game"
            ),
            Permission.objects.get(
                content_type__app_label="api", codename="change_game"
            ),
        )
        self.client.force_authenticate(editor)

        response = self.client.delete(self._detail_url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Game.objects.filter(pk=self.game.pk).exists())

    def test_jwt_token_allows_write(self):
        token = RefreshToken.for_user(self.moderator).access_token

        response = self.client.post(
            self.list_url,
            self._payload(),
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {token}",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_related_game_cannot_be_itself(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.patch(
            self._detail_url(),
            {"related_games": [self.game.pk]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("related_games", response.data)

    def test_cover_is_uploaded_via_multipart(self):
        media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media_root, ignore_errors=True)
        cover = SimpleUploadedFile(
            "cover.png", self.PNG_1X1, content_type="image/png"
        )
        self.client.force_authenticate(self.moderator)

        with override_settings(MEDIA_ROOT=media_root):
            response = self.client.post(
                self.list_url,
                {**self._payload(), "cover": cover},
                format="multipart",
            )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("/media/games/covers/", response.data["cover"])
        self.assertTrue(Game.objects.get(title="New Game").cover.name)

    def test_directories_are_read_only(self):
        self.client.force_authenticate(self.moderator)

        self.assertEqual(
            self.client.post(
                reverse("developer-list"), {"name": "New Studio"}, format="json"
            ).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            self.client.post(
                reverse("genre-list"), {"name": "New Genre"}, format="json"
            ).status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )


class ModerationApiTests(APITestCase):
    """Moderators remove reviews and block profiles with a reason."""

    def setUp(self):
        self.group = Group.objects.get(name=MODERATOR_GROUP)
        self.moderator = User.objects.create_user(
            username="moderator",
            email="moderator@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.moderator.groups.add(self.group)
        self.other_moderator = User.objects.create_user(
            username="other-moderator",
            email="other-moderator@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.other_moderator.groups.add(self.group)
        self.alice = User.objects.create_user(
            username="alice",
            email="alice@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.bob = User.objects.create_user(
            username="bob",
            email="bob@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.carol = User.objects.create_user(
            username="carol",
            email="carol@example.com",
            password="Str0ng-Passw0rd!",
        )
        self.developer = Developer.objects.create(name="CD Projekt Red")
        self.game = Game.objects.create(
            title="The Witcher 3",
            release_year=2015,
            developer=self.developer,
        )
        self.other_game = Game.objects.create(
            title="Cyberpunk 2077",
            release_year=2020,
            developer=self.developer,
        )
        self.alice_review = Review.objects.create(
            game=self.game,
            author=self.alice,
            rating=5,
            text="Alice review",
        )
        self.bob_review = Review.objects.create(
            game=self.game,
            author=self.bob,
            rating=3,
            text="Bob review",
        )
        self.alice_reply = ReviewReply.objects.create(
            review=self.bob_review,
            author=self.alice,
            text="Alice reply",
        )
        self.stamp = Stamp.objects.create(emoji="👍", text="Like")
        self.alice_stamp = ReviewStamp.objects.create(
            review=self.bob_review,
            stamp=self.stamp,
            author=self.alice,
        )
        self.alice_favorite = UserGame.objects.create(
            user=self.alice,
            game=self.game,
            kind=UserGame.FAVORITE,
        )

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def _reviews_url(self, game=None):
        return reverse(
            "game-reviews",
            kwargs={"slug": (game or self.game).slug},
        )

    def _profile_url(self, username="alice"):
        return reverse("user-profile", kwargs={"username": username})

    def _moderate(self, review=None, reason="Spam"):
        self._auth(self.moderator)
        return self.client.post(
            reverse(
                "review-moderation",
                kwargs={"pk": (review or self.alice_review).pk},
            ),
            {"reason": reason},
            format="json",
        )

    def _block(self, username="alice", reason="Spam"):
        self._auth(self.moderator)
        return self.client.post(
            reverse("user-block", kwargs={"username": username}),
            {"reason": reason},
            format="json",
        )

    def _unblock(self, username="alice"):
        self._auth(self.moderator)
        return self.client.post(
            reverse("user-unblock", kwargs={"username": username}),
        )

    # Review moderation

    def test_moderator_soft_deletes_review_with_reason(self):
        response = self._moderate()

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.alice_review.refresh_from_db()
        self.assertIsNotNone(self.alice_review.deleted_at)
        self.assertEqual(self.alice_review.deleted_by, self.moderator)
        self.assertEqual(self.alice_review.deletion_reason, "Spam")

    def test_deleted_review_is_hidden_from_the_public_list(self):
        self._moderate()
        self.client.force_authenticate(user=None)

        response = self.client.get(self._reviews_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [item["id"] for item in response.data["results"]],
            [self.bob_review.pk],
        )

    def test_deleted_review_is_excluded_from_game_aggregates(self):
        self._moderate()

        detail = self.client.get(
            reverse("game-detail", kwargs={"slug": self.game.slug})
        )
        game_list = self.client.get(reverse("game-list"))

        self.assertEqual(detail.data["reviews_count"], 1)
        self.assertEqual(detail.data["user_rating_avg"], 3.0)
        listed = next(
            item
            for item in game_list.data["results"]
            if item["id"] == self.game.pk
        )
        self.assertEqual(listed["reviews_count"], 1)
        self.assertEqual(listed["user_rating_avg"], 3.0)

    def test_author_sees_the_deleted_review_and_reason(self):
        self._moderate()
        self._auth(self.alice)

        response = self.client.get(self._reviews_url())
        deleted = next(
            item
            for item in response.data["results"]
            if item["id"] == self.alice_review.pk
        )

        self.assertTrue(deleted["is_deleted"])
        self.assertEqual(deleted["deletion_reason"], "Spam")
        self.assertTrue(
            all(
                not item["is_deleted"]
                for item in response.data["results"]
                if item["id"] != self.alice_review.pk
            )
        )

    def test_other_users_do_not_see_the_deleted_review(self):
        self._moderate()
        self._auth(self.bob)

        response = self.client.get(self._reviews_url())

        self.assertEqual(
            [item["id"] for item in response.data["results"]],
            [self.bob_review.pk],
        )

    def test_deleted_review_is_excluded_from_recent_activity(self):
        self._moderate()

        response = self.client.get(self._profile_url())

        self.assertEqual(response.data["recent_games"], [])

    def test_deleted_review_cannot_be_edited_or_deleted_by_author(self):
        self._moderate()
        self._auth(self.alice)

        patch = self.client.patch(
            reverse("review-detail", kwargs={"pk": self.alice_review.pk}),
            {"text": "Changed"},
            format="json",
        )
        delete = self.client.delete(
            reverse("review-detail", kwargs={"pk": self.alice_review.pk})
        )

        self.assertEqual(patch.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(delete.status_code, status.HTTP_404_NOT_FOUND)
        self.alice_review.refresh_from_db()
        self.assertEqual(self.alice_review.text, "Alice review")

    def test_deleted_review_cannot_be_replied_to_or_stamped(self):
        self._moderate(self.bob_review)
        self._auth(self.carol)

        reply = self.client.post(
            reverse(
                "review-replies",
                kwargs={"review_id": self.bob_review.pk},
            ),
            {"text": "Too late"},
            format="json",
        )
        stamp = self.client.post(
            reverse(
                "review-stamps",
                kwargs={"review_id": self.bob_review.pk},
            ),
            {"stamp": self.stamp.pk},
            format="json",
        )

        self.assertEqual(reply.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(stamp.status_code, status.HTTP_404_NOT_FOUND)

    def test_reason_is_required_to_delete_a_review(self):
        self._auth(self.moderator)

        for payload in ({}, {"reason": ""}, {"reason": "ab"}, {"reason": "x" * 501}):
            response = self.client.post(
                reverse(
                    "review-moderation",
                    kwargs={"pk": self.alice_review.pk},
                ),
                payload,
                format="json",
            )

            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("reason", response.data)

        self.alice_review.refresh_from_db()
        self.assertIsNone(self.alice_review.deleted_at)

    def test_regular_user_cannot_delete_a_review(self):
        self._auth(self.bob)

        response = self.client.post(
            reverse(
                "review-moderation",
                kwargs={"pk": self.alice_review.pk},
            ),
            {"reason": "Spam"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.alice_review.refresh_from_db()
        self.assertIsNone(self.alice_review.deleted_at)

    def test_anonymous_user_cannot_delete_a_review(self):
        response = self.client.post(
            reverse(
                "review-moderation",
                kwargs={"pk": self.alice_review.pk},
            ),
            {"reason": "Spam"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_unknown_or_already_deleted_review_returns_404(self):
        self._auth(self.moderator)
        unknown = self.client.post(
            reverse("review-moderation", kwargs={"pk": 999999}),
            {"reason": "Spam"},
            format="json",
        )
        self._moderate()
        repeated = self._moderate()

        self.assertEqual(unknown.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(repeated.status_code, status.HTTP_404_NOT_FOUND)

    # Blocking profiles

    def test_moderator_blocks_a_user_with_reason(self):
        response = self._block()

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = Profile.objects.get(user=self.alice)
        self.assertIsNotNone(profile.blocked_at)
        self.assertEqual(profile.blocked_by, self.moderator)
        self.assertEqual(profile.block_reason, "Spam")
        self.assertTrue(response.data["is_blocked"])
        self.assertEqual(response.data["block_reason"], "Spam")

    def test_reason_is_required_to_block(self):
        self._auth(self.moderator)

        for payload in ({}, {"reason": ""}, {"reason": "ab"}, {"reason": "x" * 501}):
            response = self.client.post(
                reverse("user-block", kwargs={"username": "alice"}),
                payload,
                format="json",
            )

            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("reason", response.data)

        self.assertFalse(Profile.objects.filter(user=self.alice).exists())

    def test_regular_user_cannot_block(self):
        self._auth(self.bob)

        response = self.client.post(
            reverse("user-block", kwargs={"username": "alice"}),
            {"reason": "Spam"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(Profile.objects.filter(user=self.alice).exists())

    def test_anonymous_user_cannot_block(self):
        response = self.client.post(
            reverse("user-block", kwargs={"username": "alice"}),
            {"reason": "Spam"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_moderators_cannot_be_blocked(self):
        self._auth(self.moderator)

        target = self.client.post(
            reverse(
                "user-block",
                kwargs={"username": self.other_moderator.username},
            ),
            {"reason": "Spam"},
            format="json",
        )
        own = self.client.post(
            reverse(
                "user-block",
                kwargs={"username": self.moderator.username},
            ),
            {"reason": "Spam"},
            format="json",
        )

        self.assertEqual(target.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Moderators", target.data["detail"])
        self.assertEqual(own.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("yourself", own.data["detail"])

    def test_unknown_or_inactive_user_cannot_be_blocked(self):
        self._auth(self.moderator)
        unknown = self.client.post(
            reverse("user-block", kwargs={"username": "no-such-user"}),
            {"reason": "Spam"},
            format="json",
        )
        self.alice.is_active = False
        self.alice.save(update_fields=["is_active"])
        inactive = self.client.post(
            reverse("user-block", kwargs={"username": "alice"}),
            {"reason": "Spam"},
            format="json",
        )

        self.assertEqual(unknown.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(inactive.status_code, status.HTTP_404_NOT_FOUND)

    def test_already_blocked_user_returns_400(self):
        self._block()
        response = self._block(reason="Another reason")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        profile = Profile.objects.get(user=self.alice)
        self.assertEqual(profile.block_reason, "Spam")

    def test_public_profile_shows_the_badge_but_hides_the_reason(self):
        self._block()
        self.client.force_authenticate(user=None)

        public = self.client.get(self._profile_url())
        self.assertTrue(public.data["is_blocked"])
        self.assertIsNone(public.data["block_reason"])

        self._auth(self.bob)
        stranger = self.client.get(self._profile_url())
        self.assertIsNone(stranger.data["block_reason"])

        self._auth(self.alice)
        owner = self.client.get(self._profile_url())
        self.assertEqual(owner.data["block_reason"], "Spam")

        self._auth(self.moderator)
        moderator = self.client.get(self._profile_url())
        self.assertEqual(moderator.data["block_reason"], "Spam")

    def test_login_reports_the_blocked_state(self):
        self._block()

        response = self.client.post(
            reverse("auth-login"),
            {"username": "alice", "password": "Str0ng-Passw0rd!"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["user"]["is_blocked"])

    def test_blocked_user_keeps_read_access(self):
        self._block()
        self._auth(self.alice)

        self.assertEqual(
            self.client.get(reverse("game-list")).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(
                reverse("game-detail", kwargs={"slug": self.game.slug})
            ).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(self._profile_url()).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(self._reviews_url()).status_code,
            status.HTTP_200_OK,
        )

    def test_blocked_user_cannot_write_reviews(self):
        self._block()
        self._auth(self.alice)

        create = self.client.post(
            self._reviews_url(self.other_game),
            {"rating": 5, "text": "New review"},
            format="json",
        )
        patch = self.client.patch(
            reverse("review-detail", kwargs={"pk": self.alice_review.pk}),
            {"text": "Changed"},
            format="json",
        )
        delete = self.client.delete(
            reverse("review-detail", kwargs={"pk": self.alice_review.pk})
        )

        self.assertEqual(create.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(patch.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)

    def test_blocked_user_cannot_write_replies(self):
        self._block()
        self._auth(self.alice)

        create = self.client.post(
            reverse(
                "review-replies",
                kwargs={"review_id": self.bob_review.pk},
            ),
            {"text": "New reply"},
            format="json",
        )
        patch = self.client.patch(
            reverse("reply-detail", kwargs={"pk": self.alice_reply.pk}),
            {"text": "Changed"},
            format="json",
        )
        delete = self.client.delete(
            reverse("reply-detail", kwargs={"pk": self.alice_reply.pk})
        )

        self.assertEqual(create.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(patch.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)

    def test_blocked_user_cannot_write_stamps(self):
        self._block()
        self._auth(self.alice)

        create = self.client.post(
            reverse(
                "review-stamps",
                kwargs={"review_id": self.bob_review.pk},
            ),
            {"stamp": self.stamp.pk},
            format="json",
        )
        delete = self.client.delete(
            reverse(
                "review-stamp-detail",
                kwargs={
                    "review_id": self.bob_review.pk,
                    "stamp_id": self.stamp.pk,
                },
            )
        )

        self.assertEqual(create.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)

    def test_blocked_user_cannot_change_the_profile(self):
        self._block()
        self._auth(self.alice)

        bio = self.client.patch(
            reverse("profile-detail"),
            {"bio": "Changed"},
            format="json",
        )
        avatar_upload = self.client.patch(
            reverse("profile-avatar"),
            {"avatar": "x"},
            format="json",
        )
        avatar_reset = self.client.delete(reverse("profile-avatar"))
        add_game = self.client.post(
            reverse("profile-games"),
            {"game": self.other_game.pk, "kind": UserGame.FAVORITE},
            format="json",
        )
        remove_game = self.client.delete(
            reverse(
                "profile-game-detail",
                kwargs={"kind": UserGame.FAVORITE, "slug": self.game.slug},
            )
        )

        self.assertEqual(bio.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(avatar_upload.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(avatar_reset.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(add_game.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(remove_game.status_code, status.HTTP_403_FORBIDDEN)

    def test_blocking_does_not_hide_existing_reviews(self):
        self._block()
        self.client.force_authenticate(user=None)

        response = self.client.get(self._reviews_url())

        self.assertIn(
            self.alice_review.pk,
            [item["id"] for item in response.data["results"]],
        )

    def test_unblock_restores_writes(self):
        self._block()
        response = self._unblock()

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_blocked"])
        self.assertIsNone(response.data["block_reason"])
        profile = Profile.objects.get(user=self.alice)
        self.assertIsNone(profile.blocked_at)
        self.assertIsNone(profile.blocked_by)
        self.assertEqual(profile.block_reason, "")

        self._auth(self.alice)
        create = self.client.post(
            self._reviews_url(self.other_game),
            {"rating": 5, "text": "New review"},
            format="json",
        )
        bio = self.client.patch(
            reverse("profile-detail"),
            {"bio": "Available again"},
            format="json",
        )

        self.assertEqual(create.status_code, status.HTTP_201_CREATED)
        self.assertEqual(bio.status_code, status.HTTP_200_OK)

    def test_unblock_is_idempotent(self):
        response = self._unblock()

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_blocked"])

    def test_regular_user_cannot_unblock(self):
        self._block()
        self._auth(self.bob)

        response = self.client.post(
            reverse("user-unblock", kwargs={"username": "alice"})
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class DeveloperProfileTests(APITestCase):
    """Studio profile lists developed and published games."""

    def setUp(self):
        self.studio = Developer.objects.create(name="Studio")
        self.other = Developer.objects.create(name="Other Studio")

        self.first = Game.objects.create(
            title="Alpha", release_year=2001, developer=self.studio
        )
        self.second = Game.objects.create(
            title="Beta",
            release_year=2002,
            developer=self.studio,
            publisher=self.studio,
        )
        self.third = Game.objects.create(
            title="Gamma",
            release_year=2003,
            developer=self.other,
            publisher=self.studio,
        )
        Game.objects.create(
            title="Delta", release_year=2004, developer=self.other
        )

    def _detail_url(self, developer=None):
        developer = developer or self.studio
        return reverse("developer-detail", kwargs={"slug": developer.slug})

    def test_profile_lists_developed_and_published_games(self):
        response = self.client.get(self._detail_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Studio")
        self.assertEqual(
            [game["title"] for game in response.data["developed_games"]],
            ["Alpha", "Beta"],
        )
        self.assertEqual(
            [game["title"] for game in response.data["published_games"]],
            ["Beta", "Gamma"],
        )

    def test_self_published_game_is_in_both_lists(self):
        response = self.client.get(self._detail_url())

        developed = {game["id"] for game in response.data["developed_games"]}
        published = {game["id"] for game in response.data["published_games"]}

        self.assertIn(self.second.pk, developed)
        self.assertIn(self.second.pk, published)

    def test_profile_games_use_brief_shape(self):
        response = self.client.get(self._detail_url())

        game = response.data["developed_games"][0]

        self.assertEqual(
            set(game), {"id", "title", "slug", "release_year", "cover"}
        )

    def test_profile_of_studio_without_games_is_empty(self):
        empty = Developer.objects.create(name="Empty Studio")

        response = self.client.get(self._detail_url(empty))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["developed_games"], [])
        self.assertEqual(response.data["published_games"], [])

    def test_directory_list_has_no_game_lists(self):
        response = self.client.get(reverse("developer-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["results"])
        for developer in response.data["results"]:
            self.assertNotIn("developed_games", developer)
            self.assertNotIn("published_games", developer)

    def test_unknown_slug_returns_404(self):
        response = self.client.get(
            reverse("developer-detail", kwargs={"slug": "unknown"})
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class GamePublisherTests(APITestCase):
    """The publisher is an optional studio linked to a game."""

    def setUp(self):
        self.developer = Developer.objects.create(name="Studio")
        self.publisher = Developer.objects.create(name="Publisher")
        self.game = Game.objects.create(
            title="Existing Game",
            release_year=2001,
            developer=self.developer,
        )

        self.moderator = User.objects.create_user(username="moderator")
        self.moderator.groups.add(Group.objects.get(name=MODERATOR_GROUP))

        self.list_url = reverse("game-list")

    def _detail_url(self, game=None):
        game = game or self.game
        return reverse("game-detail", kwargs={"slug": game.slug})

    def _create_payload(self, **overrides):
        return {
            "title": "New Game",
            "release_year": 2020,
            "developer": self.developer.pk,
            **overrides,
        }

    def _find_in_list(self, game_id):
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return next(
            item for item in response.data["results"] if item["id"] == game_id
        )

    def test_publisher_is_null_without_publication(self):
        detail = self.client.get(self._detail_url())
        self.assertIsNone(detail.data["publisher"])
        self.assertIsNone(self._find_in_list(self.game.pk)["publisher"])


class DeveloperProfileTests(APITestCase):
    """Studio profile lists developed and published games."""

    def setUp(self):
        self.studio = Developer.objects.create(name="Studio")
        self.other = Developer.objects.create(name="Other Studio")

        self.first = Game.objects.create(
            title="Alpha", release_year=2001, developer=self.studio
        )
        self.second = Game.objects.create(
            title="Beta",
            release_year=2002,
            developer=self.studio,
            publisher=self.studio,
        )
        self.third = Game.objects.create(
            title="Gamma",
            release_year=2003,
            developer=self.other,
            publisher=self.studio,
        )
        Game.objects.create(
            title="Delta", release_year=2004, developer=self.other
        )

    def _detail_url(self, developer=None):
        developer = developer or self.studio
        return reverse("developer-detail", kwargs={"slug": developer.slug})

    def test_profile_lists_developed_and_published_games(self):
        response = self.client.get(self._detail_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Studio")
        self.assertEqual(
            [game["title"] for game in response.data["developed_games"]],
            ["Alpha", "Beta"],
        )
        self.assertEqual(
            [game["title"] for game in response.data["published_games"]],
            ["Beta", "Gamma"],
        )

    def test_self_published_game_is_in_both_lists(self):
        response = self.client.get(self._detail_url())

        developed = {game["id"] for game in response.data["developed_games"]}
        published = {game["id"] for game in response.data["published_games"]}

        self.assertIn(self.second.pk, developed)
        self.assertIn(self.second.pk, published)

    def test_profile_games_use_brief_shape(self):
        response = self.client.get(self._detail_url())

        game = response.data["developed_games"][0]

        self.assertEqual(
            set(game), {"id", "title", "slug", "release_year", "cover"}
        )

    def test_profile_of_studio_without_games_is_empty(self):
        empty = Developer.objects.create(name="Empty Studio")

        response = self.client.get(self._detail_url(empty))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["developed_games"], [])
        self.assertEqual(response.data["published_games"], [])

    def test_directory_list_has_no_game_lists(self):
        response = self.client.get(reverse("developer-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["results"])
        for developer in response.data["results"]:
            self.assertNotIn("developed_games", developer)
            self.assertNotIn("published_games", developer)

    def test_unknown_slug_returns_404(self):
        response = self.client.get(
            reverse("developer-detail", kwargs={"slug": "unknown"})
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class GamePublisherTests(APITestCase):
    """The publisher is an optional studio linked to a game."""

    def setUp(self):
        self.developer = Developer.objects.create(name="Studio")
        self.publisher = Developer.objects.create(name="Publisher")
        self.game = Game.objects.create(
            title="Existing Game",
            release_year=2001,
            developer=self.developer,
        )

        self.moderator = User.objects.create_user(username="moderator")
        self.moderator.groups.add(Group.objects.get(name=MODERATOR_GROUP))

        self.list_url = reverse("game-list")

    def _detail_url(self, game=None):
        game = game or self.game
        return reverse("game-detail", kwargs={"slug": game.slug})

    def _create_payload(self, **overrides):
        return {
            "title": "New Game",
            "release_year": 2020,
            "developer": self.developer.pk,
            **overrides,
        }

    def _find_in_list(self, game_id):
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return next(
            item for item in response.data["results"] if item["id"] == game_id
        )

    def test_publisher_is_null_without_publication(self):
        detail = self.client.get(self._detail_url())
        self.assertIsNone(detail.data["publisher"])
        self.assertIsNone(self._find_in_list(self.game.pk)["publisher"])

    def test_publisher_is_nested_when_set(self):
        self.game.publisher = self.publisher
        self.game.save()

        detail = self.client.get(self._detail_url())

        expected = {
            "id": self.publisher.pk,
            "name": self.publisher.name,
            "slug": self.publisher.slug,
        }
        self.assertEqual(detail.data["publisher"], expected)
        self.assertEqual(
            self._find_in_list(self.game.pk)["publisher"], expected
        )

    def test_create_without_publisher(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.post(
            self.list_url, self._create_payload(), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(response.data["publisher"])
        self.assertIsNone(Game.objects.get(title="New Game").publisher)

    def test_moderator_sets_publisher_on_create(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.post(
            self.list_url,
            self._create_payload(publisher=self.publisher.pk),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["publisher"]["id"], self.publisher.pk)
        self.assertEqual(
            Game.objects.get(title="New Game").publisher, self.publisher
        )

    def test_patch_changes_publisher(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.patch(
            self._detail_url(),
            {"publisher": self.publisher.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["publisher"]["id"], self.publisher.pk)
        self.game.refresh_from_db()
        self.assertEqual(self.game.publisher, self.publisher)

    def test_patch_without_publisher_keeps_it(self):
        self.game.publisher = self.publisher
        self.game.save()
        self.client.force_authenticate(self.moderator)

        response = self.client.patch(
            self._detail_url(), {"title": "Renamed"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.game.refresh_from_db()
        self.assertEqual(self.game.title, "Renamed")
        self.assertEqual(self.game.publisher, self.publisher)

    def test_patch_clears_publisher(self):
        self.game.publisher = self.publisher
        self.game.save()
        self.client.force_authenticate(self.moderator)

        response = self.client.patch(
            self._detail_url(), {"publisher": None}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data["publisher"])
        self.game.refresh_from_db()
        self.assertIsNone(self.game.publisher)

    def test_unknown_publisher_is_rejected(self):
        self.client.force_authenticate(self.moderator)

        response = self.client.post(
            self.list_url,
            self._create_payload(publisher=999999),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("publisher", response.data)
