# AGENTS.md

Project context for AI agents and new developers. Read this file before changing
code so you don't waste time figuring out the structure.

## What this project is

**Metalarper** — a small video game catalog:

- `backend/` — Django + Django REST Framework: a public read-only catalog API
  plus user authentication (registration, login, token refresh); content is
  managed through the Django admin.
- `frontend/` — Next.js 16 (App Router, Server Components) + Tailwind CSS 4:
  the catalog with filters/search/sorting, a header auth panel
  (login/registration), game pages with Steam metadata plus related and
  recommended games, public user profiles with bio, avatar and favorite/recent
  game lists, and
  a moderator panel for game cards. Data is fetched from the backend
  **server-side only**.

UI text in Russian, code comments - English. Frontend docs — `frontend/README.md`.

## Mandatory agent workflow

These rules matter more than speed: agree first, then write code.

1. **Study the context.** Read this file and the relevant project files before
   changing anything. Do not guess how the code works from names alone.
2. **Ask about missing details.** If you do not have enough information to do
   the task precisely (unclear requirements, expected behavior, design, task
   boundaries, data format, affected screens/endpoints, how to verify the
   result, etc.), ask the developer **before** writing the plan or code.
   Do not silently pick one of several options and do not replace a requirement
   with a convenient assumption. One precise question is better than a wrong
   implementation.
3. **Write a plan.** Before changing any files, outline the plan: what you will
   change, in which files, what options/risks exist, how you will verify the
   result (test commands, lint, build, manual checks), and what is out of scope.
4. **Get approval.** Show the plan to the developer and explicitly ask whether
   it works for them. Start work **only after a positive answer**; agree on plan
   changes first instead of making them silently along the way.
5. **Work according to the agreed plan.** If it turns out the plan is unworkable
   or needs significant deviations, stop, explain why, and agree on a new plan.
6. **Report back.** When the whole task is done, list the changed files, what
   exactly was done, which checks were run and their results, plus any known
   limitations or remaining steps.
7. **Work in stages.** Do not try to complete a large task in one pass. Split it
   into small, self-contained stages with a clear outcome (e.g., backend
   endpoint → API client → UI → tests). Finish and verify one stage before
   starting the next, and keep the project working after every stage. If the
   task turns out to be bigger than expected, stop and propose a staged
   breakdown instead of silently expanding the scope.
8. **Propose a commit after each stage.** Once a stage is complete and its
   checks pass, report the result and propose a commit: list the changed files
   and show the suggested commit message in the project style (`Feat: ...`).
   Whether the agent creates the commit itself or leaves it to the developer is
   up to the developer — ask which they prefer. Never commit without explicit
   approval.

The only exception is an explicit developer instruction to proceed without a
plan (e.g., «сделай сразу, без вопросов»).

## Stack and versions

| Part | Technologies |
| --- | --- |
| Backend | Django 6.1.3, DRF 3.18.3, django-filter, SQLite (`backend/db.sqlite3`), Pillow, python-dotenv |
| Frontend | Next.js 16.4.6, React 19.3, TypeScript 5 (strict), Tailwind CSS 4.3, ESLint 9 |
| Python | the project uses `.venv/` at the repository root |

Important: **this is Next.js 16**, not "the Next.js you know". After
`npm install`, read the current guides in `frontend/node_modules/next/dist/docs/`
before writing code. `frontend/AGENTS.md` is generated automatically by
`next dev` — do not edit it by hand.

## Quick start

### Backend

```powershell
# from the repository root; .venv already exists
Copy-Item backend/.env.example backend/.env   # fill in a generated SECRET_KEY
.venv\Scripts\python.exe backend\manage.py migrate
.venv\Scripts\python.exe backend\manage.py createsuperuser
.venv\Scripts\python.exe backend\manage.py runserver
# optional: pre-warm/refresh the Steam cache (players, rating, news date)
.venv\Scripts\python.exe backend\manage.py refresh_steam
```

Without `backend/.env` containing `SECRET_KEY`, the app fails with
`ImproperlyConfigured`.
API: `http://127.0.0.1:8000/api/games/`, admin: `/admin/`,
covers: `http://127.0.0.1:8000/media/games/covers/...`.

### Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local   # optional, the default matches
npm run dev
```

Catalog: `http://localhost:3000`, game page: `/games/<slug>`.

### Checks

```powershell
cd backend; ..\.venv\Scripts\python.exe manage.py check
cd backend; ..\.venv\Scripts\python.exe manage.py test api
cd frontend; npm run lint
cd frontend; npm run build
```

Automated tests exist only on the backend (`backend/api/tests.py`, 222 tests):
the list is public and paginated, detail by slug, `age_rating` and `publisher`
are returned, unique slug generation; filters by genre/developer/publisher/year
range/search, including `400` on an unknown slug or non-numeric year, and the
`/api/genres/`, `/api/developers/` directories; public studio profiles with
developed and published games; user authentication (registration validation,
duplicates, password rules, login errors, issued and refreshed JWTs); reviews
(public per-game list scoped to the game, author exposed without email, newest
first, `404` for an unknown slug; authenticated create, duplicate rejection,
author-only update/delete, `401` for anonymous writes; required 0–5 rating,
boundary and out-of-range checks, rating updates; game aggregates in list and
detail, `null`/`0` without reviews, recalculation after edits; replies nested in
the review list, authenticated create (including on your own review), required
1–2000 text, author-only update/delete, `401`/`404` cases; public stamp catalog,
authenticated stamping (repeatable), `by_me`/`count` aggregates, own-review and
unknown-stamp rejection, removing one installation at a time, cascade on stamp
deletion, public user profiles without email, split/ordered game lists, add
validation and idempotent removal, automatic recent activity from reviews,
bio updates with trimming and the 500-character limit,
avatar upload/replace/reset with format,
size and corrupt-file checks; moderation (soft-deleting a review with a mandatory
reason, hiding it from the public list and aggregates while the author keeps the
reason, moderators-only access, blocking/unblocking profiles with a reason,
rejecting moderator/self blocks, the private block reason, and blocked users
keeping reads while every write returns `403`)); the public site rules list
(ordered sections, plain-text bodies, no pagination, read-only); Steam snapshot
caching with the TTL/stale flag, star calculation, and the `refresh_steam`
command; `related_games` and genre-based `recommended_games`.
External HTTP is mocked in tests. There are no frontend tests.

## Code map

### Backend

| File | Purpose |
| --- | --- |
| `backend/backend/settings.py` | settings: DRF, JWT (30 min access / 1 day refresh), pagination, SQLite, MEDIA, password validators |
| `backend/backend/urls.py` | `/admin/`, `/api/`; media is served only when `DEBUG` |
| `backend/api/models.py` | `Developer` (also used as the publisher directory), `Genre`, `Game` (with nullable `publisher`), `Review` (with soft-delete fields), `ReviewReply`, `Stamp`, `ReviewStamp`, `Profile` (with block fields), `UserGame`, `SteamSnapshot`, `RuleSection` + `unique_slug()` |
| `backend/api/serializers.py` | auth serializers (`UserSerializer` with `is_blocked`, `RegisterSerializer`, `LoginSerializer`); nested `developer`/`publisher`/`genres`, flat `cover`, `steam`, `related_games`, `recommended_games`, `GameBriefSerializer`; `DeveloperDetailSerializer` with `developed_games`/`published_games`; review serializers (`ReviewAuthorSerializer`, `ReviewSerializer` with nested `replies`, grouped `stamps`, `is_deleted`/`deletion_reason`, `ReplySerializer`); stamp serializers (`StampSerializer`, `StampMarkCreateSerializer`), `RuleSectionSerializer`; profile serializers (`ProfileSerializer` with `is_moderator`/`is_blocked`/`block_reason`, `ProfileBioSerializer`, `ProfileGameSerializer`, `ProfileGameEntrySerializer`); `ModerationReasonSerializer` |
| `backend/api/permissions.py` | `is_moderator()` (`api.change_game`), `is_blocked()`, `IsModerator` and `IsNotBlocked` (safe methods always pass) |
| `backend/api/filters.py` | `GameFilter`: `genres`, `developer`, `publisher`, `year_from`, `year_to`, `search` |
| `backend/api/views.py` | `GameViewSet` + `GenreViewSet` + `DeveloperViewSet` + `StampViewSet` (`AllowAny`, `lookup_field = "slug"` where applicable; the developer detail returns the studio profile with developed/published games); `RuleListView` (public, unpaginated site rules); `GameReviewListCreateView` (public review list without deleted rows, authenticated create; the author also sees their deleted review), `ReviewDetailView` (author-only PATCH/DELETE, deleted reviews hidden), `ReviewReplyCreateView` (authenticated reply), `ReplyDetailView` (author-only PATCH/DELETE), `ReviewStampCreateView`/`ReviewStampDeleteView` (authenticated stamping, one installation per request); `ReviewModerationView` (moderator soft delete), `UserBlockView`/`UserUnblockView` (moderator block switch); `UserProfileView` (public profile), `ProfileGameCreateView`/`ProfileGameDeleteView` (authenticated lists); `RegisterView` and `LoginView` (public, issue JWTs); all user writes require `IsNotBlocked`; list/retrieve trigger background refresh and recommendations |
| `backend/api/steam.py` | public Steam fetchers (no API key): current players, review summary, last news date |
| `backend/api/services.py` | `SteamSnapshot` cache: TTL, stale-while-revalidate, background refresh, genre recommendations |
| `backend/api/management/commands/refresh_steam.py` | cron/pre-warm command for the Steam cache (`--force`) |
| `backend/api/urls.py` | DRF `DefaultRouter`: `games`, `genres`, `developers`, `stamps`; plus `rules/`, `games/<slug>/reviews/`, `reviews/<id>/`, `reviews/<id>/moderation/`, `reviews/<id>/replies/`, `replies/<id>/`, `reviews/<id>/stamps/`, `reviews/<id>/stamps/<stamp_id>/`, `users/<username>/`, `users/<username>/block/`, `users/<username>/unblock/`, `profile/`, `profile/games/`, `profile/games/<kind>/<slug>/`, `profile/avatar/`, `auth/register/`, `auth/login/`, `auth/refresh/` |
| `backend/api/admin.py` | registers all models; `Stamp`, `Profile` and `RuleSection` are editable (`RuleSection` supports inline `order`), `SteamSnapshot`, `ReviewReply`, `ReviewStamp` and `UserGame` are read-only; review moderation fields are read-only and profiles are filtered by `blocked_at` |

### Frontend

| File | Purpose |
| --- | --- |
| `frontend/lib/api.ts` | catalog types, `ApiError`, `API_URL`, `getGames`, `getCatalogGames`, `getGame`, `getDeveloper`, `getGameReviews` (optional access token for stamp `by_me`), `getStamps`, `getRules`, `getUserProfile`, `getFacets`, filter parsing, sorting, pagination, `resolveMediaUrl`/`resolveCoverUrl`; includes `SteamData`/`GameBrief`/`Developer`/`DeveloperProfile`/`Review`/`ReviewReply`/`ReviewStamp`/`Stamp`/`RuleSection`/`UserProfile`, the site aggregates `user_rating_avg`/`reviews_count`, and the related/recommended fields |
| `frontend/lib/auth-api.ts` | server-side client for `/api/auth/*`: `login`, `register`, `refreshSession`, `AuthApiError` with per-field errors |
| `frontend/lib/auth-errors.ts` | maps API/DRF errors to Russian messages and builds `AuthFormState` for `useActionState` |
| `frontend/lib/roles.ts` | UI role helper: `isModerator()` reads the `is_moderator` flag from the auth API |
| `frontend/lib/moderator.ts` | `requireModerator()` guard: reads the session and calls `notFound()` for non-moderators |
| `frontend/lib/server-access.ts` | `withAccessToken()`: authenticated server requests with one access-token refresh; `SessionExpiredError` |
| `frontend/lib/games-api.ts` | moderator write client: `createGame`, `updateGame`, `updateGameCover`, `deleteGame`, `GameApiError` |
| `frontend/lib/game-form.ts` | game form state, parsing/validation and Russian DRF error mapping |
| `frontend/app/actions/games.ts` | moderator Server Actions for game writes; re-check the role and revalidate the catalog |
| `frontend/lib/moderation-form.ts` | `MODERATION_REASON_MIN`/`MAX` and the `ModerationActionResult` shared by the reason form and the moderation actions |
| `frontend/app/actions/moderation.ts` | Server Actions `moderateDeleteReviewAction`, `blockUserAction`, `unblockUserAction`: validate the mandatory reason, call the API through `withAccessToken()`, map Russian errors and revalidate the game/profile page |
| `frontend/lib/session.ts` | HttpOnly cookies `ml_access`/`ml_refresh`/`ml_user`: set, clear, read/normalize the current user, replace the display user after an avatar change, and replace an expired access token |
| `frontend/lib/reviews-api.ts` | server-side client for `POST /api/games/<slug>/reviews/`, `PATCH`/`DELETE /api/reviews/<id>/`, moderator `POST /api/reviews/<id>/moderation/`, replies (`POST /api/reviews/<id>/replies/`, `PATCH`/`DELETE /api/replies/<id>/`), and stamps (`POST /api/reviews/<id>/stamps/`, `DELETE /api/reviews/<id>/stamps/<stamp_id>/`); `ReviewApiError` with per-field errors |
| `frontend/lib/review-form.ts` | `ReviewFormState`/`ReviewFieldErrors` and `ReplyFormState`/`ReplyFieldErrors` shared with the review actions, the reply length limit, plus the Russian plural helper `formatReviewCount` |
| `frontend/lib/review-format.ts` | shared date formatter for review and reply cards |
| `frontend/lib/popular-review.ts` | `getPopularReview()`: the active review with the most stamp installations (repeats count), ties to the earliest review; `countReviewStamps()` |
| `frontend/app/actions/auth.ts` | Server Actions `loginAction`, `registerAction`, `logoutAction`; revalidate the root layout |
| `frontend/app/actions/reviews.ts` | Server Actions `createReviewAction`, `updateReviewAction`, `deleteReviewAction`, `createReplyAction`, `updateReplyAction`, `deleteReplyAction`, `addStampAction`, `removeStampAction`: validate the form, refresh an expired access token once, revalidate the game page |
| `frontend/lib/profiles-api.ts` | profile client: `addProfileGame`, `removeProfileGame`, `updateProfile`, `uploadAvatar`, `resetAvatar`, moderator `blockProfile`/`unblockProfile`, `ProfileApiError` with per-field errors |
| `frontend/lib/profile-form.ts` | `ProfileActionResult`, `AvatarFormState` and `BioFormState` shared with the profile actions, plus the avatar format/size and bio length constants used by the forms and the actions |
| `frontend/app/actions/profile.ts` | Server Actions `searchProfileGamesAction` (catalog search for the picker), `addProfileGameAction`, `removeProfileGameAction`, `updateProfileAction`, `uploadAvatarAction`, `resetAvatarAction`; revalidate `/users/<username>` and the header after avatar changes |
| `frontend/proxy.ts` | Next 16 proxy: refreshes the access token before rendering and clears the session when the refresh token is rejected |
| `frontend/app/layout.tsx` | root layout: header with the logo and `AuthStatus` inside `<Suspense>` |
| `frontend/app/page.tsx` | static catalog shell: the «Каталог игр» heading + search box on the right; results, search, and sidebar stream inside separate `<Suspense>` boundaries |
| `frontend/components/CatalogFilters.tsx` | server-side filters: `searchParams` + genre/developer directories |
| `frontend/components/FilterSidebar.tsx` | GET filter form (`genres`, `year_from`/`year_to`, `developer`, `publisher`, `sort`), `FILTER_FORM_ID` for the search box, and a skeleton |
| `frontend/components/CatalogSearch.tsx` | search box in the header: input and magnifier button are bound to the filter form (`form={FILTER_FORM_ID}`), plus a skeleton |
| `frontend/components/CatalogResults.tsx` | filtered request, sorting, pagination, "empty" / "no such page" / "invalid filter" / "API unavailable" states |
| `frontend/components/GameCard.tsx` | catalog grid card (`next/image`, age-rating badge, title, genres, year, developer, and the publisher when it differs) |
| `frontend/components/GameMeta.tsx` | compact game metadata: site review rating linked to `#reviews`, last update, current players, Steam link |
| `frontend/components/StarRating.tsx` | five-star fractional rating with an accessible label |
| `frontend/components/GameMiniCard.tsx` | compact card for related and recommended games |
| `frontend/components/reviews/ReviewSection.tsx` | server section «Рецензии»: sign-in hint or the review form, the most popular review in its own block, the review list without it, the stamp catalog, and the summary |
| `frontend/components/reviews/ReviewForm.tsx` | client create/edit form (`useActionState` + review Server Actions); the star rating is mandatory |
| `frontend/components/reviews/StarInput.tsx` | client 1–5 star radio picker with keyboard support and a hidden `rating` field |
| `frontend/components/reviews/ReviewCard.tsx` | one review (author linked to the profile, date, stars, text, stamp chips, replies); the owner can edit or delete it, any signed-in user can reply or stamp, moderators can soft-delete someone else's review with a reason; deleted reviews render a reason placeholder; the optional `isPopular` adds the «Самый популярный отзыв» label and highlight |
| `frontend/components/moderator/ModerationReasonForm.tsx` | client mandatory-reason form shared by review deletion and profile blocking |
| `frontend/components/moderator/ProfileBlockControl.tsx` | moderator-only block/unblock switch on a public profile, with the reason form |
| `frontend/components/reviews/ReplyForm.tsx` | client create/edit reply form (`useActionState` + reply Server Actions) |
| `frontend/components/reviews/ReplyItem.tsx` | one reply (author linked to the profile, date, text); the author can edit or delete it unless blocked |
| `frontend/components/reviews/StampPalette.tsx` | client «Добавить штамп» button with the public catalog; adds one installation, guests get a sign-in hint |
| `frontend/components/reviews/ReviewSummary.tsx` | average rating and static 5→1 star count bars |
| `frontend/components/CatalogSkeleton.tsx` | catalog skeleton with `CATALOG_PAGE_SIZE` cards |
| `frontend/components/auth/AuthStatus.tsx` | server part of the header: reads the session cookie, renders the clickable avatar, profile link and logout, or `AuthMenu`; adds the moderator badge and panel link |
| `frontend/components/RoleBadge.tsx` | «Модератор» badge next to the username |
| `frontend/app/moderator/layout.tsx` | moderator guard and shared panel frame (`instant = false`) |
| `frontend/app/moderator/games/page.tsx` | game list with title/slug/developer search, create button, notices and API error states |
| `frontend/components/moderator/GamesTable.tsx` | panel table: cover, title, slug, year, developer, publisher, genres, edit/public links and delete |
| `frontend/app/moderator/games/new/page.tsx` | create page: directories and related-game candidates |
| `frontend/app/moderator/games/[slug]/edit/page.tsx` | edit page: game, directories and related-game candidates |
| `frontend/components/moderator/GameForm.tsx` | shared controlled create/edit form, including the optional publisher, genres, related games and cover upload |
| `frontend/components/moderator/DeleteGameButton.tsx` | delete button with browser confirmation and action error state |
| `frontend/components/auth/AuthMenu.tsx` | client popover with the «Войти» button that switches between login and registration |
| `frontend/components/auth/LoginForm.tsx` | client login form (`useActionState` + `loginAction`) |
| `frontend/components/auth/RegisterForm.tsx` | client registration form (`useActionState` + `registerAction`) |
| `frontend/app/games/[slug]/page.tsx` | game detail page: cover with the age-rating badge, `GameMeta`, description, linked developer/publisher, related and recommended sections, and `ReviewSection`; `ApiError(404)` → `notFound()` |
| `frontend/app/studios/[slug]/page.tsx` | public studio page: developed and published games from `GET /api/developers/<slug>/`; `ApiError(404)` → `notFound()` |
| `frontend/app/rules/page.tsx` | public «Правила сайта» page: a prerendered shell plus a `<Suspense>` list of admin-defined sections with plain-text paragraphs, an empty state and an API error state |
| `frontend/components/SiteFooter.tsx` | site footer with the only link to `/rules`; rendered by the root layout and pinned to the bottom |
| `frontend/app/users/[username]/page.tsx` | public profile page: avatar or an initial placeholder, username, registration date, bio, owner-only edit mode and favorites picker, the favorite/recent game sections, the public «Заблокирован» badge, the owner's reason banner and the moderator block control; `ApiError(404)` → `notFound()` |
| `frontend/components/UserAvatar.tsx` | clickable round avatar linked to the profile: `next/image` or the first letter of the username; used in the header and next to review/reply authors |
| `frontend/components/profile/ProfileEditor.tsx` | owner-only edit mode: toggles the avatar form and the bio editor |
| `frontend/components/profile/BioForm.tsx` | owner-only «о себе» textarea calling `updateProfileAction` |
| `frontend/components/profile/ProfileGamePicker.tsx` | owner-only client search over the catalog (debounced Server Action) with «В избранное»; marks games already in the manual list |
| `frontend/components/profile/AvatarForm.tsx` | owner-only client avatar upload/reset form: file input, format/size hint, upload and «Удалить» errors |
| `frontend/components/profile/ProfileGameCard.tsx` | profile game card: `GameMiniCard` plus «Убрать» for the owner of a manual list |
| `frontend/components/profile/RemoveGameButton.tsx` | client «Убрать» button calling `removeProfileGameAction` with an inline error |
| `frontend/app/error.tsx` | client error boundary |
| `frontend/app/not-found.tsx` | 404 page |
| `frontend/next.config.ts` | `cacheComponents`, `partialPrefetching`, `images.remotePatterns` derived from `API_URL` |

## API contract

```
GET /api/games/?page=N   -> { count, next, previous, results: [Game] }
GET /api/games/<slug>/   -> Game
GET /api/games/<slug>/reviews/ -> { count, next, previous, results: [Review] }
POST /api/games/<slug>/reviews/ -> 201 Review       (authenticated)
PATCH /api/reviews/<id>/  -> 200 Review              (author only)
DELETE /api/reviews/<id>/ -> 204                     (author only)
POST /api/reviews/<id>/moderation/ -> 204            (moderator, mandatory reason)
POST /api/reviews/<id>/replies/ -> 201 Reply         (authenticated)
PATCH /api/replies/<id>/  -> 200 Reply               (author only)
DELETE /api/replies/<id>/ -> 204                     (author only)
GET /api/stamps/         -> { count, next, previous, results: [Stamp] }
GET /api/rules/          -> [RuleSection]              (public, unpaginated)
POST /api/reviews/<id>/stamps/ -> 201 StampSummary   (authenticated)
DELETE /api/reviews/<id>/stamps/<stamp_id>/ -> 204    (authenticated)
GET /api/users/<username>/ -> 200 Profile           (public)
POST /api/users/<username>/block/ -> 200 Profile     (moderator, mandatory reason)
POST /api/users/<username>/unblock/ -> 200 Profile   (moderator, idempotent)
PATCH /api/profile/ -> 200 Profile                     (authenticated, bio)
POST /api/profile/games/ -> 201 ProfileGameEntry     (authenticated)
DELETE /api/profile/games/<kind>/<slug>/ -> 204      (authenticated, idempotent)
PATCH /api/profile/avatar/ -> 200 Profile            (authenticated, multipart)
DELETE /api/profile/avatar/ -> 200 Profile           (authenticated, resets)
GET /api/genres/         -> { count, next, previous, results: [Genre] }
GET /api/developers/     -> { count, next, previous, results: [Developer] }
```

Registration (public):

```
POST /api/auth/register/
{ "username": "...", "email": "...", "password": "...", "password_confirm": "..." }
-> 201 { "user": {id, username, email, avatar, is_moderator, is_blocked}, "access": "<jwt>", "refresh": "<jwt>" }
```

- `username` and `email` are unique (checked case-insensitively); `password` is
  validated by `AUTH_PASSWORD_VALIDATORS` and must match `password_confirm`.
- Validation errors -> `400` with per-field messages.

Login (public):

```
POST /api/auth/login/
{ "username": "...", "password": "..." }
-> 200 { "user": {id, username, email, avatar, is_moderator, is_blocked}, "access": "<jwt>", "refresh": "<jwt>" }
```

- Wrong password, unknown user and inactive account all return the same
  `401 {"detail": "Invalid username or password.", "code": "invalid_credentials"}`.

Token refresh (public):

```
POST /api/auth/refresh/
{ "refresh": "<jwt>" }
-> 200 { "access": "<jwt>" }
```

- Invalid or expired refresh -> `401` with `code: "token_not_valid"`.
- Refresh rotation is disabled, so the response contains only a new access
  token; the client keeps the same refresh token until it expires.

Game list filters (`django-filter`, `backend/api/filters.py`):

```
GET /api/games/?genres=rpg&genres=action&developer=fromsoftware
                &publisher=bandai-namco
                &year_from=2015&year_to=2020&search=witcher&page=1
```

`Game`: `id, title, slug, release_year, developer {id,name,slug},
publisher {id,name,slug} | null, genres [{id,name,slug}], description,
age_rating, cover (absolute or relative URL), user_rating_avg, reviews_count,
steam, related_games, recommended_games`.
`user_rating_avg` is the site's own average review rating rounded to one
decimal (`null` without reviews); `reviews_count` is the number of reviews.
Both are computed from `Review` on every request (subqueries, no N+1) and are
separate from Steam's `steam.rating_stars`.
`Genre` and `Developer`: `id, name, slug` in the directories.
`GameBrief` (inside `related_games` / `recommended_games`):
`id, title, slug, release_year, cover`.

`GET /api/developers/<slug>/` is the public studio profile:
`id, name, slug, developed_games [GameBrief], published_games [GameBrief]`.
`developed_games` are games where the company is `developer`,
`published_games` are games where it is `publisher`; both are sorted by
release year (newest first), then title, and can be empty. The list endpoint
`GET /api/developers/` stays flat without the game lists.

`steam` is `null` when `steam_appid` is not set; otherwise:

```
steam: {
  appid, store_url,            // https://store.steampowered.com/app/<appid>/
  current_players,             // Steam, current players right now
  rating_stars, rating_votes,  // review summary → 0–5 stars + review count
  last_updated,                // ISO-8601, date of the latest Steam news item
  is_stale                     // true while cached data is older than 15 min
}
```

- `related_games` — manual M2M ("same universe / story"), ordered by `title`.
- `recommended_games` — computed from shared genres: up to 4 games, more shared
  genres first, then by title; the game itself is excluded.
- Both are present in the list and in the detail response; the list computes
  them for the current page only.
- `Review`: `id, author {id, username, avatar, is_moderator}, rating, text,
  is_deleted, deletion_reason, replies, stamps, created_at, updated_at`.
  `GET /api/games/<slug>/reviews/` is public and paginated (12 per page, newest
  first) and lists only active reviews; a signed-in author additionally sees
  their own soft-deleted review (with `is_deleted: true` and the reason); an
  unknown slug → `404`. The author is exposed without email. One review per user
  per game (`UniqueConstraint` on `game` + `author`).
  `POST /api/games/<slug>/reviews/` requires a JWT and derives `game`/`author`
  from the URL and the session (payload cannot spoof them); a second review for
  the same game → `400`. `PATCH`/`DELETE /api/reviews/<id>/` are author-only and
  ignore deleted reviews (`404`); another user's review is invisible (`404`, not
  `403`). `text` is optional, up to 5000 characters.
- `POST /api/reviews/<id>/moderation/` with `{"reason": "..."}` (moderator only)
  soft-deletes another user's review: the row keeps `deleted_at`, `deleted_by`
  and `deletion_reason`, while public lists and the game aggregates ignore it.
  The reason is mandatory (3–500 characters); a missing/empty reason → `400`, an
  unknown or already deleted review → `404`, a regular user → `403`, no JWT →
  `401`. The game's `user_rating_avg`/`reviews_count` and the author's
  `recent_games` exclude deleted reviews.
- `replies` — nested list of replies (oldest first), each
  `id, author {id, username, avatar, is_moderator}, text, created_at, updated_at`. Any authenticated
  user can reply via `POST /api/reviews/<id>/replies/`, including the review's
  own author; a user can leave several replies. `text` is required, 1–2000
  characters. `PATCH`/`DELETE /api/replies/<id>/` are author-only; another
  user's reply is invisible (`404`). Without a JWT → `401`.
- `stamps` — grouped installations of the stamp catalog on a review, sorted by
  text: `[{id, emoji, text, count, by_me}]`. `count` is the number of
  installations (the same user may install the same stamp several times);
  `by_me` is `false` for anonymous requests. `GET /api/stamps/` is the public
  catalog (`id, emoji, text`, paginated); it is managed in the admin and has no
  write API. `POST /api/reviews/<id>/stamps/` with `{"stamp": <id>}` adds one
  installation (authenticated); stamping your own review → `400`, an unknown
  stamp → `400`, an unknown review → `404`. `DELETE
  /api/reviews/<id>/stamps/<stamp_id>/` removes one installation of that stamp
  by the current user (`204`); without one → `404`. Deleting a stamp in the
  admin cascades to its installations.
- `Profile`: `id, username, date_joined, avatar, bio, is_moderator, is_blocked,
  block_reason, favorite_games, recent_games`.
  `GET /api/users/<username>/` is public (active users only, no email).
  `is_blocked` is a public flag; `block_reason` is filled only for the profile
  owner and for moderators (`null` for everybody else, including anonymous).
  `favorite_games` is the manual list, newest addition first; `recent_games`
  is automatic, built from the user's latest reviews (newest review first, up
  to 8 distinct games, replies ignored). Both are `[GameBrief]` and can be
  empty. `avatar` is an absolute media URL or `null`; `bio` is plain text up to
  500 characters.
- `PATCH /api/profile/` with `{"bio": "..."}` updates the current user's
  «о себе» text (authenticated, trimmed, up to 500 characters; an empty string
  clears it). The row is created lazily and the response is the updated profile.
- `POST /api/profile/games/` with `{"game": <id>, "kind": "favorite"|"recent"}`
  adds a game to a manual list (authenticated); a duplicate → `400`, an unknown
  game or kind → `400`. The UI only uses `favorite`; `recent` stays for backward
  compatibility because old rows are kept, but the automatic recent activity
  ignores `UserGame.RECENT`.
- `DELETE /api/profile/games/<kind>/<slug>/` removes the current user's entry
  and is idempotent (`204` even when there is nothing to remove); an unknown
  kind → `400`.
- `PATCH /api/profile/avatar/` with a multipart `avatar` file uploads or
  replaces the current user's avatar (`200` with the updated profile); the row
  is created lazily. JPEG/PNG/WebP only, up to 5 MB; a missing file, a wrong
  type, an oversized upload or a corrupt image → `400` with an `avatar` error.
  The previous file is removed from storage. `DELETE /api/profile/avatar/`
  removes the file and resets `avatar` to `null` (`200`; also fine without an
  avatar). Both require a JWT.
- `rating` is a required integer from 0 to 5 on create (0 is valid); values
  outside the range → `400`. On PATCH it may be omitted (partial update).
- `POST /api/users/<username>/block/` with `{"reason": "..."}` (moderator only)
  blocks an active non-moderator profile and returns the updated `Profile`. The
  reason is mandatory (3–500 characters); blocking yourself or another
  moderator → `400`, an already blocked profile → `400`, an unknown/inactive
  user → `404`. `POST /api/users/<username>/unblock/` is moderator-only and
  idempotent (`200`). A blocked user keeps full read access and can log in, but
  every write — reviews, replies, stamps, bio, avatar and favorite lists —
  returns `403` (`IsNotBlocked` in `backend/api/permissions.py`). Existing
  reviews of a blocked user stay visible.

- Pagination — DRF `PageNumberPagination`, `PAGE_SIZE = 12`; the first-page link
  does not contain `?page=1`.
- Filter logic: "AND" between groups, "OR" within `genres`/`developer`.
  An unknown slug or a non-numeric year → `400`.
- There is no `ordering` parameter: games are sorted by `title` by default.
  The frontend handles year sorting itself — it loads every page of the already
  filtered result (`getCatalogGames`) and slices it into pages of 12.
- Requests use `cache: "no-store"`, so the catalog always shows fresh data;
  completed responses are cached in process memory for 60 seconds.

## Steam data cache

External Steam data never blocks a catalog request (stale-while-revalidate):

- `SteamSnapshot` (OneToOne to `Game`) stores `current_players`,
  `rating_stars`, `rating_votes`, `last_updated`, `refreshed_at`.
- On list/retrieve, `services.ensure_snapshots_async()` checks
  `refreshed_at` against `STEAM_TTL` (15 min) and starts a daemon thread that
  refreshes stale snapshots through a `ThreadPoolExecutor`
  (`MAX_WORKERS = 6`, single-flight per appid).
- The response is built from the cache immediately: the first request after a
  cold start returns `null` fields with `is_stale: true`, and the data appears
  on the next request once the background refresh finishes.
- If all external calls fail, the snapshot is not overwritten: old values stay
  and `is_stale` remains `true` (the next request retries in the background).
- Sources (`backend/api/steam.py`, no API key, 5 s timeout):
  - players — `ISteamUserStats/GetNumberOfCurrentPlayers`;
  - rating — `IStoreBrowseService/GetItems` (`summary_filtered`:
    `percent_positive` → stars, `review_count` → votes), with the classic
    `store.steampowered.com/appreviews` endpoint as a fallback;
  - `last_updated` — `ISteamNews/GetNewsForApp/v2`, the latest news date (an
    approximation of the last patch, not a guaranteed patch date).
- `manage.py refresh_steam` updates stale snapshots synchronously (use
  `--force` to refresh everything); it is intended for cron/pre-warming in
  production.

## Data model and rules

- `Developer` and `Genre`: `name` (unique) + an auto-generated `slug`. The
  same `Developer` directory stores publishers, so a company can both develop
  and publish games.
- `Game`: `title`, `slug`, `release_year` (≥ 1950, indexed), FK `developer`
  (`on_delete=PROTECT`, `related_name="games"`), nullable FK `publisher` (the
  same `Developer` model, `on_delete=PROTECT`,
  `related_name="published_games"`), M2M `genres` (`blank=True`),
  `description`, `age_rating` (free-form string, e.g. `18+`/`PEGI 16`),
  `cover` (`games/covers/`), `created_at`, `steam_appid` (unique, nullable),
  M2M `related_games` (self, non-symmetrical, `related_name="related_to"`).
- `SteamSnapshot`: OneToOne to `Game` (`related_name="steam_snapshot"`),
  `current_players`, `rating_stars` (Decimal, 0–5), `rating_votes`,
  `last_updated`, `refreshed_at` (`auto_now`). Filled only by the background
  refresh or the `refresh_steam` command; read-only in the admin.
- `Review`: FK `game` (`related_name="reviews"`, `CASCADE`), FK `author`
  (user, `related_name="reviews"`, `CASCADE`), `rating`
  (`PositiveSmallIntegerField`, 0–5, default `0`), `text` (optional, max 5000),
  `created_at`, `updated_at`; ordered newest first; unique per game + author.
  Soft-delete fields: `deleted_at` (nullable), `deleted_by` (FK user,
  `SET_NULL`) and `deletion_reason` (max 500, default empty). A deleted review
  stays in the table, so the author keeps the unique pair and sees the reason.
- `ReviewReply`: FK `review` (`related_name="replies"`, `CASCADE`), FK `author`
  (user, `related_name="review_replies"`, `CASCADE`), `text` (required, max
  2000), `created_at`, `updated_at`; ordered oldest first; no uniqueness (a user
  may reply several times).
- `Stamp`: `emoji` (max 16) and `text` (max 32, unique); ordered by `text`;
  managed in the admin, users only attach existing stamps.
- `ReviewStamp`: FK `review` (`related_name="stamp_marks"`, `CASCADE`), FK
  `stamp` (`related_name="marks"`, `CASCADE`), FK `author` (user,
  `related_name="review_stamps"`, `CASCADE`), `created_at`; no uniqueness, so
  repeated installations are counted.
- `Profile`: OneToOne to user (`related_name="profile"`, `CASCADE`), `avatar`
  (`ImageField`, `avatars/`, optional), `bio` (`TextField`, up to 500, default
  empty), block fields `blocked_at` (nullable), `blocked_by` (FK user,
  `SET_NULL`) and `block_reason` (max 500, default empty), `updated_at`; created
  lazily on the first avatar upload, bio save, favorite add or block (admin may
  also create it).
- `UserGame`: FK `user` (`related_name="game_lists"`, `CASCADE`), FK `game`
  (`related_name="user_lists"`, `CASCADE`), `kind` (`favorite` / `recent`),
  `added_at`; unique per user + game + kind, ordered newest first. Only
  `favorite` is editable in the UI now; legacy `recent` rows are kept but no
  longer shown, because recent activity comes from reviews.
- `RuleSection`: `title` (max 200), `body` (plain text, max 5000, blank lines
  separate paragraphs), `order` (default 0), `created_at`, `updated_at`;
  ordered by `order`, then `id`; managed in the Django admin and exposed through
  the read-only `GET /api/rules/`. No draft flag: a saved section is public.
- Game review aggregates (`user_rating_avg`, `reviews_count`) are computed on
  read from non-deleted reviews, not stored; they are shown in both the game
  list and the detail page.
- `age_rating` is maintained manually: Steam does not expose ESRB/PEGI in the
  used endpoints.
- Ordering: games by `title`, developers and genres by `name`.
- `unique_slug()` (in `models.py`) builds a slug from the name via
  `slugify(..., allow_unicode=True)` and appends `-2`, `-3` on collisions.
  The slug is only generated on first save: renaming does not change it, so game
  URLs stay stable.
- Migrations: `backend/api/migrations/` (0001 — games/developers, 0002 — genres,
  0003 — `age_rating`, `steam_appid`, `related_games`, `SteamSnapshot`,
  0004 — `Review`, 0005 — `Review.rating`, 0006 — `ReviewReply`,
  0007 — `Stamp`, `ReviewStamp`, 0008 — `Profile`, `UserGame`, 0009 —
  `Profile.bio`, 0010 — review soft-delete and profile block fields,
  0011 — `RuleSection`, 0012 — `Game.publisher`).
  After changing models: `manage.py makemigrations api && manage.py migrate`.

## Conventions

- Server Components by default. Client components are limited to `app/error.tsx`
  (needs `"use client"` for `reset`), the auth UI (`AuthMenu`, `LoginForm`,
  `RegisterForm`), the review UI (`ReviewForm`, `StarInput`, `ReviewCard`,
  `ReplyForm`, `ReplyItem`, `StampPalette`), the moderation UI
  (`ModerationReasonForm`, `ProfileBlockControl`) and the profile controls
  (`ProfileEditor`, `ProfileGamePicker`, `BioForm`, `AvatarForm`,
  `RemoveGameButton`).
- Fetch catalog data only through helpers from `lib/api.ts`; auth calls go
  through `lib/auth-api.ts`, review writes through `lib/reviews-api.ts`, profile
  list writes through `lib/profiles-api.ts`. When changing serializers, update
  the types in `lib/api.ts` too so the TS contract does not drift.
- Review writes run in Server Actions (`app/actions/reviews.ts`): the access
  token stays in an HttpOnly cookie, so the browser cannot call the API with a
  Bearer token itself. An expired access token is refreshed once via
  `lib/auth-api.ts` and the new token is written with `setAccessCookie`.
- Profiles live at `/users/<username>` and are public; the owner is detected by
  comparing `getCurrentUser().id` with the profile, and only then are the edit
  mode, the favorites picker and «Убрать» rendered (and only while the profile
  is not blocked). List writes run in `app/actions/profile.ts` and revalidate
  the owner's profile page, so the lists refresh after every change. The
  picker's search is a debounced Server Action over `getGames()`.
- Moderation is inline: `ReviewCard` shows «Удалить как модератор» for other
  users' active reviews, and `/users/<username>` shows `ProfileBlockControl` for
  non-moderator profiles. Both use `ModerationReasonForm` and the Server Actions
  in `app/actions/moderation.ts`; the reason is mandatory (3–500 characters).
  The backend repeats the permission and blocked-state checks, so the UI flags
  are only hints. Soft-deleted reviews render a placeholder with the reason for
  their author; blocked users see a notice instead of forms, a banner with the
  reason on their profile, and a public «Заблокирован» badge.
- The site rules live at `/rules`: `getRules()` reads the unpaginated
  `GET /api/rules/`, and the page renders sections with `whitespace-pre-line`
  (plain text, no HTML). Sections are managed in the Django admin
  (`RuleSection`, inline `order`); there is no draft flag. The only entry point
  is the «Правила сайта» link in `SiteFooter`, which the root layout renders for
  every page.
- The most popular review is computed on the frontend by
  `getPopularReview()` (`lib/popular-review.ts`) from the full review list that
  `ReviewSection` already collects: the API is not involved. Popularity is the
  sum of `stamps[].count`, so repeated installations count; deleted reviews and
  reviews without stamps never win; ties go to the earliest review, then the
  lower id. The winner gets the highlighted «Самый популярный отзыв» block above
  the form/list and is removed from the regular list, while the average rating
  and the star distribution still include it.
- The manual «Избранное» list is the only editable game list. «Недавно играл»
  is computed by `ProfileSerializer` from the user's latest `Review` rows (up
  to 8 distinct games, newest review first, replies ignored); legacy
  `UserGame` rows with `kind="recent"` are kept in the database but no longer
  shown or edited.
- Bio changes go through `PATCH /api/profile/` (500 characters, optional, an
  empty string clears it) and create the `Profile` row lazily. The backend
  keeps the request user's cached `profile` relation in sync so the response
  contains the new text immediately.
- Avatars go through `PATCH`/`DELETE /api/profile/avatar/` with the same
  `withAccessToken()` path. The 5 MB / JPEG-PNG-WebP limits live in
  `lib/profile-form.ts` and are checked in the action and again in the backend
  (Pillow `verify()`); files are stored as-is under `MEDIA_ROOT/avatars/`, and a
  replacement or reset deletes the previous file.
- The JWT session lives in HttpOnly cookies (`ml_access`, `ml_refresh`,
  `ml_user`): tokens never reach browser JavaScript or `localStorage`. Server
  Actions in `app/actions/auth.ts` set and clear them; `proxy.ts` refreshes the
  access token before rendering when it is missing or about to expire, and
  clears the session if the backend rejects the refresh token.
- Authenticated writes go through `withAccessToken()` (`lib/server-access.ts`):
  it renews the access cookie once on `401` and retries. Because it writes a
  cookie, call it only from Server Actions or Route Handlers.
- Game writes use `lib/games-api.ts`: `POST` sends the fields and cover in one
  multipart request, `PATCH` sends text fields as JSON and replaces the cover
  with a separate multipart request, `DELETE` removes the card. The slug is
  generated by the backend: it is not sent on create and is shown read-only on
  edit.
- External data goes through `backend/api/steam.py` (HTTP) and
  `backend/api/services.py` (caching/refresh). Do not call Steam from views or
  serializers: the API must stay fast and independent of the external service.
- `steam_appid`, `age_rating`, and `related_games` are edited in the Django
  admin; `SteamSnapshot` is filled automatically and is read-only there.
- In Next 16 `params` and `searchParams` are `Promise`s and must be awaited
  (see `CatalogResults`, `CatalogFilters`, and `GameDetails`).
- Catalog filters are a plain GET form; state lives in the URL:
  `genres` (multiple), `developer`, `publisher`, `year_from`, `year_to`,
  `search`, `sort`, `page`. The first six names match API parameters; `sort`
  is frontend-only.
- The search box lives outside the sidebar form and is bound to it via the
  `form={FILTER_FORM_ID}` attribute (the constant lives in `FilterSidebar.tsx`),
  so search is applied together with the filters. Uncontrolled inputs are reset
  via `key`; otherwise stale values remain after soft navigation (reset, "back").
- API errors: `ApiError` with `status` (0 — network unreachable, 404 — no such
  game/page).
- Styling — Tailwind utility classes directly in JSX; dark theme via
  `prefers-color-scheme` and `dark:` classes. Global tokens — `app/globals.css`.
- Covers: `resolveCoverUrl()` turns a relative path into an absolute one; the
  domain for `next/image` comes from `API_URL` in `next.config.ts`, so changing
  the backend domain only requires changing the environment variable.
- Frontend environment variables: `API_URL` (default
  `http://127.0.0.1:8000`). The `NEXT_PUBLIC_` prefix is not needed: requests
  and role checks run server-side, so no CORS is required on the backend.
- Commit style in history: a capitalized prefix (`Feat: ...`,
  `security: ...`).

## Pitfalls

- `DEBUG = True` and `ALLOWED_HOSTS = ["*"]` are hardcoded — this is dev
  configuration; production needs separate settings/env variables.
- SimpleJWT is wired into `DEFAULT_AUTHENTICATION_CLASSES`, and the default
  permissions are `IsAuthenticated`; `GameViewSet` explicitly sets `AllowAny`.
  Any new viewset without explicit `permission_classes` will be closed to
  anonymous users.
- JWT is installed; registration and login issue access/refresh tokens and
  `/api/auth/refresh/` renews the access token. Logout/blacklist are not
  implemented (`token_blacklist` is not installed), so refresh tokens cannot be
  revoked before they expire.
- `LoginView` has `authentication_classes = []` and overrides
  `get_authenticate_header()` so wrong credentials produce `401` instead of
  DRF's `403` fallback for views without authenticators.
- `User.email` is not unique at the database level (standard Django `User`):
  `RegisterSerializer` checks uniqueness case-insensitively, so a race between
  concurrent requests could still create duplicates. A custom user model would
  fix this properly.
- `django-cors-headers` is in the dependencies and middleware, but
  `CORS_ALLOWED_ORIGINS` is not set — it will need configuring if API calls
  move to the client.
- `psycopg2-binary` is in `requirements.txt` even though SQLite is used.
  Python dependency versions are not pinned.
- `frontend/node_modules` is not in the repository: run `npm install` before
  working on the frontend, otherwise you get neither Next types nor docs.
- The moderator role comes from Django permissions: the auth API exposes
  `is_moderator` when the user has `api.change_game` (the «Модераторы» group
  grants it; superusers have it implicitly). The flag is stored in `ml_user`
  at login, so a group change requires signing in again to refresh the header
  and panel; review/reply badges are computed per API request. The `ml_user`
  cookie is not signed, so it is not a security boundary — server actions
  repeat the guard and the API is the real protection.
- `is_blocked` is copied into `ml_user` at login (and after an avatar change),
  so a block or unblock does not refresh the cookie of the affected user.
  The backend enforces the block on every write immediately (`403`), but the UI
  may keep showing forms until the user signs in again or the session is
  refreshed. The public profile badge is computed per API request.
- A soft-deleted review keeps its unique `game + author` pair, so its author
  cannot write a new review for the same game; they see the deletion reason
  instead. Allowing a replacement review would require a partial unique index
  and an explicit product decision.
- Blocking is not retroactive: existing reviews, replies and stamps of the
  blocked user stay visible, and the block only prevents new writes and profile
  changes. A blocked user can still log in and read the site.
- `RuleSection.body` is plain text: blank lines become paragraph breaks via
  `whitespace-pre-line`. Do not switch the page to Markdown/HTML or
  `dangerouslySetInnerHTML` without sanitizing the admin input first.
- `GET /api/rules/` returns a bare JSON list (`pagination_class = None`), not a
  `{count, next, previous, results}` page: do not feed it to `collectPages`.
- Next 16 with `cacheComponents` rejects `new Date()` during prerendering, so
  `SiteFooter` deliberately has no current year. Add dynamic/footer values only
  behind a client component or `"use cache"` boundary.
- Editing a card with a new cover takes two requests: JSON `PATCH` for the
  fields, then multipart `PATCH` only with `cover`. If the second request fails,
  the text changes are already saved; the form reports the cover error
  separately instead of rolling the card back.
- Deleting a game through the API removes its M2M links and Steam snapshot but
  leaves the cover file on disk. Clean `backend/media/games/covers/` manually
  if orphaned files become a problem.
- Avatars are stored as-is (no resize or re-encoding), so a 5 MB avatar stays
  5 MB. Replacing or resetting an avatar deletes the previous file, but deleting
  a user (or a `Profile` row) in the admin leaves `backend/media/avatars/`
  orphaned — clean it manually if needed.
- The current `db.sqlite3` is empty (0 games), and `backend/media/` does not
  exist yet — it will be created on the first cover upload. Use `/admin/` to
  populate data.
- Cover domains are restricted by `remotePatterns` (`/media/**`) and
  `dangerouslyAllowLocalIP` for local addresses: if covers start coming from
  another host/path, edit `next.config.ts`.
- `PAGE_SIZE` (12) in the DRF settings and `CATALOG_PAGE_SIZE` in
  `frontend/lib/api.ts` are linked manually: update both when changing the page
  size (the catalog skeleton takes the constant from `lib/api.ts`).
- `GameCard` (the catalog grid) shows the cover with an `age_rating` badge,
  title, genres, year, developer, and the publisher when it differs from the
  developer. Steam data, related and recommended games are rendered on the game
  page (`GameMeta`, `StarRating`, `GameMiniCard`), so do not assume the grid
  shows Steam metadata. The game page links both companies to `/studios/<slug>`,
  the public studio profile backed by `getDeveloper()`. The publisher comes from
  the same `Developer` directory as the developer, so the sidebar reuses the
  `/api/developers/` facets for both selects.
- Steam refresh runs as a daemon thread inside the web process: best-effort and
  lost on restart. For production reliability use `manage.py refresh_steam` from
  cron (or a worker); multi-worker deployments share the DB cache, but the
  in-flight appid set is per process.
- Steam may throttle: the 15-minute TTL and single-flight per appid are the
  first line of defense. If throttling appears, raise `STEAM_TTL` or move the
  refresh to a worker/cron instead of increasing request-time calls.
- For a cold cache the first response returns `steam` fields as `null` with
  `is_stale: true`; the data appears on a subsequent request. This is expected,
  not a bug.
- The `store.steampowered.com/appreviews` fallback can redirect to the store
  home page in some networks (bot/geo protection). The primary rating source is
  `IStoreBrowseService/GetItems`; if Steam changes endpoints, fix only
  `backend/api/steam.py`.
- `last_updated` is the date of the latest Steam news item, not a guaranteed
  patch date, and may be `null` for games without news.
- Recommendations scan every game that shares at least one genre and intersect
  genres in Python: fine for a small catalog, but revisit (SQL limits, cache)
  if the catalog grows large.
- With SQLite, a background refresh write can rarely collide with a request
  ("database is locked"); writes are short, but a real deployment should use
  PostgreSQL or a separate refresh worker.
