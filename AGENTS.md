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
  recommended games, and a moderator panel for game cards. Data is fetched
  from the backend **server-side only**.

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

Automated tests exist only on the backend (`backend/api/tests.py`, 47 tests):
the list is public and paginated, detail by slug, `age_rating` is returned,
unique slug generation; filters by genre/developer/year range/search, including
`400` on an unknown slug or non-numeric year, and the `/api/genres/`,
`/api/developers/` directories; user authentication (registration validation,
duplicates, password rules, login errors, issued and refreshed JWTs); Steam
snapshot caching with the TTL/stale flag, star calculation, and the
`refresh_steam` command; `related_games` and genre-based `recommended_games`.
External HTTP is mocked in tests. There are no frontend tests.

## Code map

### Backend

| File | Purpose |
| --- | --- |
| `backend/backend/settings.py` | settings: DRF, JWT (30 min access / 1 day refresh), pagination, SQLite, MEDIA, password validators |
| `backend/backend/urls.py` | `/admin/`, `/api/`; media is served only when `DEBUG` |
| `backend/api/models.py` | `Developer`, `Genre`, `Game`, `SteamSnapshot` + `unique_slug()` |
| `backend/api/serializers.py` | auth serializers (`UserSerializer`, `RegisterSerializer`, `LoginSerializer`); nested `developer`/`genres`, flat `cover`, `steam`, `related_games`, `recommended_games`, `GameBriefSerializer` |
| `backend/api/filters.py` | `GameFilter`: `genres`, `developer`, `year_from`, `year_to`, `search` |
| `backend/api/views.py` | `GameViewSet` + `GenreViewSet` + `DeveloperViewSet` (`AllowAny`, `lookup_field = "slug"`); `RegisterView` and `LoginView` (public, issue JWTs); list/retrieve trigger background refresh and recommendations |
| `backend/api/steam.py` | public Steam fetchers (no API key): current players, review summary, last news date |
| `backend/api/services.py` | `SteamSnapshot` cache: TTL, stale-while-revalidate, background refresh, genre recommendations |
| `backend/api/management/commands/refresh_steam.py` | cron/pre-warm command for the Steam cache (`--force`) |
| `backend/api/urls.py` | DRF `DefaultRouter`: `games`, `genres`, `developers`; plus `auth/register/`, `auth/login/`, `auth/refresh/` |
| `backend/api/admin.py` | registers all four models; `SteamSnapshot` is read-only |

### Frontend

| File | Purpose |
| --- | --- |
| `frontend/lib/api.ts` | catalog types, `ApiError`, `API_URL`, `getGames`, `getCatalogGames`, `getGame`, `getFacets`, filter parsing, sorting, pagination, `resolveCoverUrl`; includes `SteamData`/`GameBrief` and the related/recommended fields |
| `frontend/lib/auth-api.ts` | server-side client for `/api/auth/*`: `login`, `register`, `refreshSession`, `AuthApiError` with per-field errors |
| `frontend/lib/auth-errors.ts` | maps API/DRF errors to Russian messages and builds `AuthFormState` for `useActionState` |
| `frontend/lib/roles.ts` | server-only UI role: parses `MODERATOR_USERNAMES`, `isModerator()` |
| `frontend/lib/moderator.ts` | `requireModerator()` guard: reads the session and calls `notFound()` for non-moderators |
| `frontend/lib/session.ts` | HttpOnly cookies `ml_access`/`ml_refresh`/`ml_user`: set, clear, and read the current user |
| `frontend/lib/server-access.ts` | `withAccessToken()`: authenticated server requests with one access-token refresh; `SessionExpiredError` |
| `frontend/lib/games-api.ts` | moderator write client: `createGame`, `updateGame`, `updateGameCover`, `deleteGame`, `GameApiError` |
| `frontend/lib/game-form.ts` | game form state, parsing/validation and Russian DRF error mapping |
| `frontend/app/actions/auth.ts` | Server Actions `loginAction`, `registerAction`, `logoutAction`; revalidate the root layout |
| `frontend/app/actions/games.ts` | moderator Server Actions for game writes; re-check the role and revalidate the catalog |
| `frontend/proxy.ts` | Next 16 proxy: refreshes the access token before rendering and clears the session when the refresh token is rejected |
| `frontend/app/layout.tsx` | root layout: header with the logo and `AuthStatus` inside `<Suspense>` |
| `frontend/app/page.tsx` | static catalog shell: the «Каталог игр» heading + search box on the right; results, search, and sidebar stream inside separate `<Suspense>` boundaries |
| `frontend/components/CatalogFilters.tsx` | server-side filters: `searchParams` + genre/developer directories |
| `frontend/components/FilterSidebar.tsx` | GET filter form (`genres`, `year_from`/`year_to`, `developer`, `sort`), `FILTER_FORM_ID` for the search box, and a skeleton |
| `frontend/components/CatalogSearch.tsx` | search box in the header: input and magnifier button are bound to the filter form (`form={FILTER_FORM_ID}`), plus a skeleton |
| `frontend/components/CatalogResults.tsx` | filtered request, sorting, pagination, "empty" / "no such page" / "invalid filter" / "API unavailable" states |
| `frontend/components/GameCard.tsx` | catalog grid card (`next/image`, age-rating badge, title, genres, year, developer) |
| `frontend/components/GameMeta.tsx` | compact game metadata: stars, last update, current players, Steam link |
| `frontend/components/StarRating.tsx` | five-star fractional rating with an accessible label |
| `frontend/components/GameMiniCard.tsx` | compact card for related and recommended games |
| `frontend/components/CatalogSkeleton.tsx` | catalog skeleton with `CATALOG_PAGE_SIZE` cards |
| `frontend/components/auth/AuthStatus.tsx` | server part of the header: reads the session cookie, renders the user and logout, or `AuthMenu`; adds the moderator badge and panel link |
| `frontend/components/RoleBadge.tsx` | «Модератор» badge next to the username |
| `frontend/app/moderator/layout.tsx` | moderator guard and shared panel frame (`instant = false`) |
| `frontend/app/moderator/games/page.tsx` | game list with title/slug/developer search, create button, notices and API error states |
| `frontend/components/moderator/GamesTable.tsx` | panel table: cover, title, slug, year, developer, genres, edit/public links and delete |
| `frontend/app/moderator/games/new/page.tsx` | create page: directories and related-game candidates |
| `frontend/app/moderator/games/[slug]/edit/page.tsx` | edit page: game, directories and related-game candidates |
| `frontend/components/moderator/GameForm.tsx` | shared controlled create/edit form, including genres, related games and cover upload |
| `frontend/components/moderator/DeleteGameButton.tsx` | delete button with browser confirmation and action error state |
| `frontend/components/auth/AuthMenu.tsx` | client popover with the «Войти» button that switches between login and registration |
| `frontend/components/auth/LoginForm.tsx` | client login form (`useActionState` + `loginAction`) |
| `frontend/components/auth/RegisterForm.tsx` | client registration form (`useActionState` + `registerAction`) |
| `frontend/app/games/[slug]/page.tsx` | game detail page: cover with the age-rating badge, `GameMeta`, description, related and recommended sections; `ApiError(404)` → `notFound()` |
| `frontend/app/error.tsx` | client error boundary |
| `frontend/app/not-found.tsx` | 404 page |
| `frontend/next.config.ts` | `cacheComponents`, `partialPrefetching`, `images.remotePatterns` derived from `API_URL` |

## API contract

```
GET /api/games/?page=N   -> { count, next, previous, results: [Game] }
GET /api/games/<slug>/   -> Game
GET /api/genres/         -> { count, next, previous, results: [Genre] }
GET /api/developers/     -> { count, next, previous, results: [Developer] }
```

Registration (public):

```
POST /api/auth/register/
{ "username": "...", "email": "...", "password": "...", "password_confirm": "..." }
-> 201 { "user": {id, username, email}, "access": "<jwt>", "refresh": "<jwt>" }
```

- `username` and `email` are unique (checked case-insensitively); `password` is
  validated by `AUTH_PASSWORD_VALIDATORS` and must match `password_confirm`.
- Validation errors -> `400` with per-field messages.

Login (public):

```
POST /api/auth/login/
{ "username": "...", "password": "..." }
-> 200 { "user": {id, username, email}, "access": "<jwt>", "refresh": "<jwt>" }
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
                &year_from=2015&year_to=2020&search=witcher&page=1
```

`Game`: `id, title, slug, release_year, developer {id,name,slug},
genres [{id,name,slug}], description, age_rating, cover (absolute or relative
URL), steam, related_games, recommended_games`.
`Genre` and `Developer`: `id, name, slug`.
`GameBrief` (inside `related_games` / `recommended_games`):
`id, title, slug, release_year, cover`.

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

- `Developer` and `Genre`: `name` (unique) + an auto-generated `slug`.
- `Game`: `title`, `slug`, `release_year` (≥ 1950, indexed), FK `developer`
  (`on_delete=PROTECT`, `related_name="games"`), M2M `genres` (`blank=True`),
  `description`, `age_rating` (free-form string, e.g. `18+`/`PEGI 16`),
  `cover` (`games/covers/`), `created_at`, `steam_appid` (unique, nullable),
  M2M `related_games` (self, non-symmetrical, `related_name="related_to"`).
- `SteamSnapshot`: OneToOne to `Game` (`related_name="steam_snapshot"`),
  `current_players`, `rating_stars` (Decimal, 0–5), `rating_votes`,
  `last_updated`, `refreshed_at` (`auto_now`). Filled only by the background
  refresh or the `refresh_steam` command; read-only in the admin.
- `age_rating` is maintained manually: Steam does not expose ESRB/PEGI in the
  used endpoints.
- Ordering: games by `title`, developers and genres by `name`.
- `unique_slug()` (in `models.py`) builds a slug from the name via
  `slugify(..., allow_unicode=True)` and appends `-2`, `-3` on collisions.
  The slug is only generated on first save: renaming does not change it, so game
  URLs stay stable.
- Migrations: `backend/api/migrations/` (0001 — games/developers, 0002 — genres,
  0003 — `age_rating`, `steam_appid`, `related_games`, `SteamSnapshot`).
  After changing models: `manage.py makemigrations api && manage.py migrate`.

## Conventions

- Server Components by default. Client components are limited to `app/error.tsx`
  (needs `"use client"` for `reset`) and the auth UI: `AuthMenu`, `LoginForm`,
  `RegisterForm`.
- Fetch catalog data only through helpers from `lib/api.ts`; auth calls go
  through `lib/auth-api.ts`. When changing serializers, update the types in
  `lib/api.ts` too so the TS contract does not drift.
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
  `genres` (multiple), `developer`, `year_from`, `year_to`, `search`, `sort`,
  `page`. The first five names match API parameters; `sort` is frontend-only.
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
  `http://127.0.0.1:8000`) and `MODERATOR_USERNAMES` (comma-separated usernames
  that see the moderator UI; empty by default). The `NEXT_PUBLIC_` prefix is
  not needed: requests and role checks run server-side, so no CORS is required
  on the backend and the list never reaches the browser.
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
- The moderator role is UI-only in the frontend: `MODERATOR_USERNAMES` decides
  who sees the badge/panel, while the backend checks the Django group
  «Модераторы» (`add/change/delete_game`). A name in the list without the group
  gets `403` on write; permissions without the name simply hide the panel.
  The `ml_user` cookie is not signed, so the list is not a security boundary —
  server actions repeat the guard and the API is the real protection.
- Editing a card with a new cover takes two requests: JSON `PATCH` for the
  fields, then multipart `PATCH` only with `cover`. If the second request fails,
  the text changes are already saved; the form reports the cover error
  separately instead of rolling the card back.
- Deleting a game through the API removes its M2M links and Steam snapshot but
  leaves the cover file on disk. Clean `backend/media/games/covers/` manually
  if orphaned files become a problem.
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
  title, genres, year, and developer. Steam data, related and recommended games
  are rendered on the game page (`GameMeta`, `StarRating`, `GameMiniCard`), so
  do not assume the grid shows Steam metadata.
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
