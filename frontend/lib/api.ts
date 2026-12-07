/**
 * Thin client for the Django REST API.
 *
 * Requests run on the server only (Server Components), so API_URL does not
 * need a NEXT_PUBLIC_ prefix and never reaches the browser bundle. This also
 * removes the need to configure CORS on the backend.
 *
 * Filtering is handled by the backend (`GameFilter`): genres, developer,
 * publisher, year_from, year_to. The API has no year sorting, so the frontend
 * loads every page of the already filtered result and sorts it itself.
 */

import { io } from "next/cache";

export const API_URL = (
  process.env.API_URL ?? "http://127.0.0.1:8000"
).replace(/\/+$/, "");

/** Page size configured by DRF (PAGE_SIZE = 12). */
export const CATALOG_PAGE_SIZE = 12;

/** How long a downloaded response stays in server memory. */
const CACHE_TTL_MS = 60_000;

/** Guard against endless pagination if the catalog grows too large. */
const MAX_PAGES = 500;

/** How many distinct filter sets are kept in the cache. */
const MAX_CACHED_QUERIES = 30;

export type Developer = {
  id: number;
  name: string;
  slug: string;
};

/** Public studio profile: games the company developed and published. */
export type DeveloperProfile = Developer & {
  developed_games: GameBrief[];
  published_games: GameBrief[];
};

export type Genre = {
  id: number;
  name: string;
  slug: string;
};

export type SteamData = {
  appid: number;
  store_url: string;
  current_players: number | null;
  rating_stars: number | null;
  rating_votes: number | null;
  last_updated: string | null;
  is_stale: boolean;
};

export type GameBrief = {
  id: number;
  title: string;
  slug: string;
  release_year: number;
  cover: string | null;
};

export type Game = {
  id: number;
  title: string;
  slug: string;
  release_year: number;
  developer: Developer;
  /** Company that published the game; `null` when it is not set. */
  publisher: Developer | null;
  genres: Genre[];
  description: string;
  age_rating: string;
  cover: string | null;
  /** Site average review rating rounded to one decimal; `null` without reviews. */
  user_rating_avg: number | null;
  /** Number of site reviews. */
  reviews_count: number;
  steam: SteamData | null;
  related_games: GameBrief[];
  recommended_games: GameBrief[];
};

/** Public author card used by reviews and replies. */
export type ReviewAuthor = {
  id: number;
  username: string;
  avatar: string | null;
  is_moderator: boolean;
};

/** A reply to a review, oldest first inside a review. */
export type ReviewReply = {
  id: number;
  author: ReviewAuthor;
  text: string;
  created_at: string;
  updated_at: string;
};

/** A catalog stamp that can be attached to reviews. */
export type Stamp = {
  id: number;
  emoji: string;
  text: string;
};

/** Installations of one catalog stamp on a review. */
export type ReviewStamp = {
  id: number;
  emoji: string;
  text: string;
  count: number;
  by_me: boolean;
};

/** One section of the public site rules page. */
export type RuleSection = {
  id: number;
  title: string;
  /** Plain text: blank lines separate paragraphs. */
  body: string;
  /** Admin-defined position; sections are returned already sorted. */
  order: number;
  updated_at: string;
};

/** A user review as returned by `/api/games/<slug>/reviews/`. */
export type Review = {
  id: number;
  author: ReviewAuthor;
  rating: number;
  text: string;
  /** Soft-deleted by a moderator and shown only to its author. */
  is_deleted: boolean;
  /** Empty unless the review was removed by a moderator. */
  deletion_reason: string;
  replies: ReviewReply[];
  stamps: ReviewStamp[];
  created_at: string;
  updated_at: string;
};

/** The two independent game lists of a profile. */
export type ProfileGameKind = "favorite" | "recent";

/** Public user profile returned by `/api/users/<username>/`. */
export type UserProfile = {
  id: number;
  username: string;
  date_joined: string;
  avatar: string | null;
  bio: string;
  is_moderator: boolean;
  is_blocked: boolean;
  /** Only filled for the profile owner and moderators. */
  block_reason: string | null;
  favorite_games: GameBrief[];
  recent_games: GameBrief[];
};

export type Paginated<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

export type CatalogSort = "title" | "year-desc" | "year-asc";

export type CatalogFilters = {
  /** Genre slugs; values within the group are combined with OR. */
  genres: string[];
  /** Developer slug. */
  developer: string | null;
  /** Publisher slug; the publisher comes from the same company directory. */
  publisher: string | null;
  /** Lower release year bound. */
  yearFrom: number | null;
  /** Upper release year bound. */
  yearTo: number | null;
  /** Title search; an empty string disables search. */
  search: string;
  sort: CatalogSort;
};

export type CatalogFacets = {
  genres: Genre[];
  developers: Developer[];
};

export type CatalogSearchParams = {
  page?: string | string[];
  genres?: string | string[];
  developer?: string | string[];
  publisher?: string | string[];
  year_from?: string | string[];
  year_to?: string | string[];
  search?: string | string[];
  sort?: string | string[];
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ApiError";
  }
}

async function fetchJson<T>(
  url: string,
  access?: string | null,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        ...(access ? { Authorization: `Bearer ${access}` } : {}),
      },
      // Data must be fresh on every API request.
      cache: "no-store",
    });
  } catch (cause) {
    throw new ApiError(
      0,
      `Не удалось подключиться к API по адресу ${API_URL}`,
      { cause },
    );
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      `API вернул ошибку ${response.status} для ${new URL(url).pathname}`,
    );
  }

  return (await response.json()) as T;
}

function request<T>(path: string, access?: string | null): Promise<T> {
  return fetchJson<T>(`${API_URL}${path}`, access);
}

/** Guards against a pagination link pointing to a foreign host. */
function sameOriginUrl(url: string): string {
  const target = new URL(url);
  const api = new URL(API_URL);

  if (target.origin !== api.origin) {
    throw new ApiError(0, "API вернул ссылку пагинации на чужой домен.");
  }

  return target.toString();
}

/**
 * Collects every page of a list by following DRF's next links.
 * The MAX_PAGES guard keeps pagination from becoming endless.
 */
async function collectPages<T>(
  firstPage: Promise<Paginated<T>>,
  access?: string | null,
): Promise<T[]> {
  const first = await firstPage;
  const items = [...first.results];

  let next = first.next;
  let pages = 1;

  while (next) {
    pages += 1;

    if (pages > MAX_PAGES) {
      throw new ApiError(
        0,
        `Слишком много страниц (больше ${MAX_PAGES}): ` +
          "полная выгрузка для фильтров стала слишком дорогой.",
      );
    }

    const page = await fetchJson<Paginated<T>>(sameOriginUrl(next), access);
    items.push(...page.results);
    next = page.next;
  }

  return items;
}

/** Filter parameters in the shape the backend expects. */
function filterParams(filters: CatalogFilters): URLSearchParams {
  const params = new URLSearchParams();

  for (const genre of filters.genres) {
    params.append("genres", genre);
  }

  if (filters.developer) {
    params.set("developer", filters.developer);
  }

  if (filters.publisher) {
    params.set("publisher", filters.publisher);
  }

  if (filters.yearFrom !== null) {
    params.set("year_from", String(filters.yearFrom));
  }

  if (filters.yearTo !== null) {
    params.set("year_to", String(filters.yearTo));
  }

  if (filters.search) {
    params.set("search", filters.search);
  }

  return params;
}

/** Path to the game list with filters and an optional page. */
function gamesPath(filters: CatalogFilters, page = 1): string {
  const params = filterParams(filters);

  if (page > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();
  return `/api/games/${query ? `?${query}` : ""}`;
}

/** One catalog page filtered by the backend. */
export function getGames(
  filters: CatalogFilters,
  page = 1,
): Promise<Paginated<Game>> {
  return request<Paginated<Game>>(gamesPath(filters, page));
}

export function getGame(slug: string): Promise<Game> {
  return request<Game>(`/api/games/${encodeURIComponent(slug)}/`);
}

/** Public studio profile with developed and published games. */
export function getDeveloper(slug: string): Promise<DeveloperProfile> {
  return request<DeveloperProfile>(
    `/api/developers/${encodeURIComponent(slug)}/`,
  );
}

/**
 * The whole catalog without filters, for the moderator panel.
 *
 * The catalog page cache is intentionally bypassed: the panel must show a
 * card right after it was created or changed.
 */
export function getAllGames(): Promise<Game[]> {
  return collectPages(request<Paginated<Game>>("/api/games/"));
}
/** 
 * All reviews of one game, newest first.
 *
 * The endpoint is paginated, so every page is collected: the review list and
 * the per-star summary both need the complete set. Passing the access token
 * makes the API fill `stamps[].by_me` for the current user.
 */
export function getGameReviews(
  slug: string,
  access?: string | null,
): Promise<Review[]> {
  return collectPages(
    request<Paginated<Review>>(
      `/api/games/${encodeURIComponent(slug)}/reviews/`,
      access,
    ),
    access,
  );
}

/** The public stamp catalog; small, so every page is collected. */
export function getStamps(): Promise<Stamp[]> {
  return collectPages(request<Paginated<Stamp>>("/api/stamps/"));
}

/** Public site rules, ordered by the admin-defined position. */
export function getRules(): Promise<RuleSection[]> {
  return request<RuleSection[]>("/api/rules/");
}

/** Public profile with the favorite and recent game lists. */
export function getUserProfile(username: string): Promise<UserProfile> {
  return request<UserProfile>(
    `/api/users/${encodeURIComponent(username)}/`,
  );
}

type GamesCacheEntry = { games: Game[]; expiresAt: number };

const gamesCache = new Map<string, GamesCacheEntry>();
const gamesInFlight = new Map<string, Promise<Game[]>>();

function rememberGames(key: string, games: Game[]) {
  if (gamesCache.size >= MAX_CACHED_QUERIES) {
    const oldest = gamesCache.keys().next();
    if (!oldest.done) {
      gamesCache.delete(oldest.value);
    }
  }

  gamesCache.set(key, { games, expiresAt: Date.now() + CACHE_TTL_MS });
}

/**
 * Returns the whole filtered catalog.
 *
 * The backend can filter but cannot sort by year, so sorting needs every
 * match. The result is cached in process memory for a minute; concurrent
 * requests share the same promise.
 */
export async function getCatalogGames(filters: CatalogFilters): Promise<Game[]> {
  // Read Date.now() for the cache: without io() this value would be captured
  // during prerendering and Next.js would report an "unstable value".
  await io();

  const key = gamesPath(filters);
  const cached = gamesCache.get(key);

  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.games);
  }

  let inFlight = gamesInFlight.get(key);

  if (!inFlight) {
    inFlight = collectPages(getGames(filters))
      .then((games) => {
        rememberGames(key, games);
        return games;
      })
      .finally(() => {
        gamesInFlight.delete(key);
      });

    gamesInFlight.set(key, inFlight);
  }

  return inFlight;
}

let facetsCache: { facets: CatalogFacets; expiresAt: number } | null = null;
let facetsInFlight: Promise<CatalogFacets> | null = null;

/**
 * Sidebar directories: genres and developers.
 *
 * Both lists are paginated by DRF, so they are read completely and cached
 * together: they change rarely and are small.
 */
export async function getFacets(): Promise<CatalogFacets> {
  await io();

  if (facetsCache && facetsCache.expiresAt > Date.now()) {
    return Promise.resolve(facetsCache.facets);
  }

  if (!facetsInFlight) {
    facetsInFlight = Promise.all([
      collectPages(request<Paginated<Genre>>("/api/genres/")),
      collectPages(request<Paginated<Developer>>("/api/developers/")),
    ])
      .then(([genres, developers]) => {
        const facets = { genres, developers };
        facetsCache = { facets, expiresAt: Date.now() + CACHE_TTL_MS };
        return facets;
      })
      .finally(() => {
        facetsInFlight = null;
      });
  }

  return facetsInFlight;
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseYear(value: string | undefined): number | null {
  const year = Number.parseInt(value ?? "", 10);
  return Number.isFinite(year) && year >= 1950 ? year : null;
}

const SORT_VALUES: CatalogSort[] = ["title", "year-desc", "year-asc"];

/** Parses searchParams into a normalized set of filters. */
export function parseCatalogFilters(
  params: CatalogSearchParams,
): CatalogFilters {
  const genresRaw = params.genres;
  const genres = (
    Array.isArray(genresRaw) ? genresRaw : genresRaw ? [genresRaw] : []
  ).filter(Boolean);

  let yearFrom = parseYear(firstValue(params.year_from));
  let yearTo = parseYear(firstValue(params.year_to));

  // If the bounds are swapped, swap them back instead of returning an empty catalog.
  if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) {
    [yearFrom, yearTo] = [yearTo, yearFrom];
  }

  const sortRaw = firstValue(params.sort) as CatalogSort | undefined;

  return {
    genres: [...new Set(genres)],
    developer: firstValue(params.developer) || null,
    publisher: firstValue(params.publisher) || null,
    yearFrom,
    yearTo,
    search: (firstValue(params.search) ?? "").trim(),
    sort:
      sortRaw && SORT_VALUES.includes(sortRaw) ? sortRaw : "title",
  };
}

/** Sorts games on the frontend: the API has no ordering parameter. */
export function sortGames(games: Game[], sort: CatalogSort): Game[] {
  const sorted = [...games];

  sorted.sort((a, b) => {
    switch (sort) {
      case "year-desc":
        return (
          b.release_year - a.release_year ||
          a.title.localeCompare(b.title, "ru")
        );
      case "year-asc":
        return (
          a.release_year - b.release_year ||
          a.title.localeCompare(b.title, "ru")
        );
      default:
        return a.title.localeCompare(b.title, "ru");
    }
  });

  return sorted;
}

/** Splits the filtered catalog into pages. */
export function paginateGames(games: Game[], page: number) {
  const totalPages = Math.max(1, Math.ceil(games.length / CATALOG_PAGE_SIZE));
  const start = (page - 1) * CATALOG_PAGE_SIZE;

  return {
    items: games.slice(start, start + CATALOG_PAGE_SIZE),
    total: games.length,
    totalPages,
    page,
  };
}

/** Catalog link that preserves filters and the page number. */
export function buildCatalogHref(
  filters: CatalogFilters,
  page = 1,
): string {
  const params = filterParams(filters);

  if (filters.sort !== "title") {
    params.set("sort", filters.sort);
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export function hasActiveFilters(filters: CatalogFilters): boolean {
  return (
    filters.genres.length > 0 ||
    filters.developer !== null ||
    filters.publisher !== null ||
    filters.yearFrom !== null ||
    filters.yearTo !== null ||
    filters.search !== ""
  );
}

export function hasCustomSort(filters: CatalogFilters): boolean {
  return filters.sort !== "title";
}

/** Normalizes searchParams.page to a safe page number. */
export function parsePageParam(
  value: string | string[] | undefined,
): number {
  const page = Number.parseInt(firstValue(value) ?? "", 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

/** Media files (covers, avatars) may arrive as absolute or relative URLs. */
export function resolveMediaUrl(path: string | null): string | null {
  if (!path) {
    return null;
  }

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return new URL(path, `${API_URL}/`).toString();
}

/** Backwards-compatible name used by game cards and detail pages. */
export const resolveCoverUrl = resolveMediaUrl;
