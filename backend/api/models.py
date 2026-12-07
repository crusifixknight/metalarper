from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils.text import slugify


def unique_slug(model, value, instance_pk=None):
    """Build a unique slug for model, appending -2, -3 ... on collisions."""
    base = slugify(value, allow_unicode=True) or "item"
    candidate = base
    suffix = 2
    queryset = model.objects.all()
    if instance_pk is not None:
        queryset = queryset.exclude(pk=instance_pk)
    while queryset.filter(slug=candidate).exists():
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


class Developer(models.Model):
    name = models.CharField("название", max_length=255, unique=True)
    slug = models.SlugField("slug", max_length=255, unique=True, blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "студия"
        verbose_name_plural = "студии"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = unique_slug(Developer, self.name, self.pk)
        super().save(*args, **kwargs)


class Genre(models.Model):
    name = models.CharField("название", max_length=100, unique=True)
    slug = models.SlugField("slug", max_length=100, unique=True, blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "жанр"
        verbose_name_plural = "жанры"

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = unique_slug(Genre, self.name, self.pk)
        super().save(*args, **kwargs)


class Game(models.Model):
    title = models.CharField("название", max_length=255)
    slug = models.SlugField("slug", max_length=255, unique=True, blank=True)
    release_year = models.PositiveSmallIntegerField(
        "год выпуска",
        validators=[MinValueValidator(1950)],
        db_index=True,
    )
    developer = models.ForeignKey(
        Developer,
        verbose_name="студия разработки",
        related_name="games",
        on_delete=models.PROTECT,
    )
    publisher = models.ForeignKey(
        Developer,
        verbose_name="издатель",
        related_name="published_games",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        help_text="Компания, выпустившая игру; может отличаться от разработчика.",
    )
    genres = models.ManyToManyField(
        Genre,
        verbose_name="жанры",
        related_name="games",
        blank=True,
    )
    description = models.TextField("описание", blank=True)
    age_rating = models.CharField(
        "возрастной рейтинг",
        max_length=32,
        blank=True,
        help_text="Например: 18+, PEGI 16, ESRB M.",
    )
    cover = models.ImageField("обложка", upload_to="games/covers/", blank=True)
    created_at = models.DateTimeField("добавлена", auto_now_add=True)
    steam_appid = models.PositiveIntegerField(
        "Steam AppID",
        null=True,
        blank=True,
        unique=True,
        help_text="ID игры в Steam; нужен для игроков, рейтинга и даты обновления.",
    )
    related_games = models.ManyToManyField(
        "self",
        verbose_name="связанные игры",
        related_name="related_to",
        symmetrical=False,
        blank=True,
        help_text="Игры той же вселенной или сюжетной линии.",
    )

    class Meta:
        ordering = ["title"]
        verbose_name = "игра"
        verbose_name_plural = "игры"

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = unique_slug(Game, self.title, self.pk)
        super().save(*args, **kwargs)


class Review(models.Model):
    """User review of a game.

    One review per user per game; the author is a required part of the review
    so the frontend can show who wrote it.
    """

    game = models.ForeignKey(
        Game,
        verbose_name="игра",
        related_name="reviews",
        on_delete=models.CASCADE,
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="автор",
        related_name="reviews",
        on_delete=models.CASCADE,
    )
    text = models.TextField("текст", max_length=5000, blank=True)
    rating = models.PositiveSmallIntegerField(
        "оценка",
        default=0,
        validators=[MinValueValidator(0), MaxValueValidator(5)],
    )
    created_at = models.DateTimeField("создан", auto_now_add=True)
    updated_at = models.DateTimeField("обновлён", auto_now=True)
    deleted_at = models.DateTimeField("удалён", null=True, blank=True)
    deleted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="удалил модератор",
        related_name="moderated_reviews",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    deletion_reason = models.TextField(
        "причина удаления",
        max_length=500,
        blank=True,
        default="",
    )

    class Meta:
        ordering = ["-created_at", "-id"]
        verbose_name = "отзыв"
        verbose_name_plural = "отзывы"
        constraints = [
            models.UniqueConstraint(
                fields=("game", "author"),
                name="unique_review_per_game_author",
            ),
        ]

    def __str__(self):
        return f"{self.author} — {self.game}"


class ReviewReply(models.Model):
    """Reply to a review.

    Any authenticated user may reply, including the review's author. A user
    can leave several replies under the same review, so there is no unique
    constraint here.
    """

    review = models.ForeignKey(
        Review,
        verbose_name="отзыв",
        related_name="replies",
        on_delete=models.CASCADE,
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="автор",
        related_name="review_replies",
        on_delete=models.CASCADE,
    )
    text = models.TextField("текст", max_length=2000)
    created_at = models.DateTimeField("создан", auto_now_add=True)
    updated_at = models.DateTimeField("обновлён", auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name = "ответ на отзыв"
        verbose_name_plural = "ответы на отзывы"

    def __str__(self):
        return f"{self.author} — ответ на {self.review_id}"


class Stamp(models.Model):
    """Stamp catalog entry: an emoji plus a short label.

    Managed through the admin; users only attach existing stamps to reviews.
    """

    emoji = models.CharField("эмодзи", max_length=16)
    text = models.CharField("текст", max_length=32, unique=True)

    class Meta:
        ordering = ["text"]
        verbose_name = "штамп"
        verbose_name_plural = "штампы"

    def __str__(self):
        return f"{self.emoji} {self.text}"


class ReviewStamp(models.Model):
    """One stamp installation on a review.

    A user may install the same stamp several times, so there is no unique
    constraint; the count is part of the review payload.
    """

    review = models.ForeignKey(
        Review,
        verbose_name="отзыв",
        related_name="stamp_marks",
        on_delete=models.CASCADE,
    )
    stamp = models.ForeignKey(
        Stamp,
        verbose_name="штамп",
        related_name="marks",
        on_delete=models.CASCADE,
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="автор",
        related_name="review_stamps",
        on_delete=models.CASCADE,
    )
    created_at = models.DateTimeField("создан", auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name = "установленный штамп"
        verbose_name_plural = "установленные штампы"

    def __str__(self):
        return f"{self.stamp} — {self.review_id}"


class Profile(models.Model):
    """Extra public data of a user: currently only the avatar.

    The row is created lazily on the first avatar upload; users without one
    simply have no avatar and no profile row.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        verbose_name="пользователь",
        related_name="profile",
        on_delete=models.CASCADE,
    )
    avatar = models.ImageField(
        "аватар",
        upload_to="avatars/",
        blank=True,
        null=True,
    )
    bio = models.TextField(
        "о себе",
        max_length=500,
        blank=True,
        default="",
    )
    blocked_at = models.DateTimeField("заблокирован", null=True, blank=True)
    blocked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="заблокировал",
        related_name="blocked_profiles",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    block_reason = models.TextField(
        "причина блокировки",
        max_length=500,
        blank=True,
        default="",
    )
    updated_at = models.DateTimeField("обновлён", auto_now=True)

    class Meta:
        verbose_name = "профиль"
        verbose_name_plural = "профили"

    def __str__(self):
        return f"Профиль {self.user}"


class UserGame(models.Model):
    """A game added by a user to one of the profile lists.

    The two lists are independent: the same game may be both favorite and
    recent, but never twice in the same list.
    """

    FAVORITE = "favorite"
    RECENT = "recent"
    KIND_CHOICES = (
        (FAVORITE, "избранное"),
        (RECENT, "недавно играл"),
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="пользователь",
        related_name="game_lists",
        on_delete=models.CASCADE,
    )
    game = models.ForeignKey(
        Game,
        verbose_name="игра",
        related_name="user_lists",
        on_delete=models.CASCADE,
    )
    kind = models.CharField("список", max_length=10, choices=KIND_CHOICES)
    added_at = models.DateTimeField("добавлен", auto_now_add=True)

    class Meta:
        ordering = ["-added_at", "-id"]
        verbose_name = "игра в профиле"
        verbose_name_plural = "игры в профилях"
        constraints = [
            models.UniqueConstraint(
                fields=("user", "game", "kind"),
                name="unique_user_game_kind",
            ),
        ]

    def __str__(self):
        return f"{self.user} — {self.get_kind_display()}: {self.game.title}"


class SteamSnapshot(models.Model):
    """Cache of external Steam data for a game card.

    Values are refreshed by background requests to public Steam endpoints
    (players, reviews, news). While the data is fresh, the API serves it from
    this table and does not call external services.
    """

    game = models.OneToOneField(
        Game,
        verbose_name="игра",
        related_name="steam_snapshot",
        on_delete=models.CASCADE,
    )
    current_players = models.PositiveIntegerField(
        "активных игроков", null=True, blank=True
    )
    rating_stars = models.DecimalField(
        "рейтинг, звёзды",
        max_digits=3,
        decimal_places=1,
        null=True,
        blank=True,
    )
    rating_votes = models.PositiveIntegerField("оценок", null=True, blank=True)
    last_updated = models.DateTimeField("последнее обновление игры", null=True, blank=True)
    refreshed_at = models.DateTimeField("обновлён", auto_now=True)

    class Meta:
        verbose_name = "снимок Steam"
        verbose_name_plural = "снимки Steam"

    def __str__(self):
        return f"Steam-данные: {self.game.title}"


class RuleSection(models.Model):
    """One section of the public site rules page.

    Sections are managed in the Django admin and ordered by ``order``. The
    body is plain text: blank lines separate paragraphs, line breaks are
    preserved on the page.
    """

    title = models.CharField("заголовок", max_length=200)
    body = models.TextField(
        "текст",
        max_length=5000,
        help_text="Абзацы разделяйте пустой строкой; переносы строк сохранятся.",
    )
    order = models.PositiveIntegerField("порядок", default=0)
    created_at = models.DateTimeField("создан", auto_now_add=True)
    updated_at = models.DateTimeField("обновлён", auto_now=True)

    class Meta:
        ordering = ["order", "id"]
        verbose_name = "раздел правил"
        verbose_name_plural = "правила сайта"

    def __str__(self):
        return self.title
