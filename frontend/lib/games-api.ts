/**
 * Server-side client for the moderator game write endpoints.
 *
 * The backend accepts JSON for regular fields and multipart for a cover upload
 * (the cover is an ImageField). Reads stay in `lib/api.ts`; this module only
 * handles create, change and delete.
 */

import type { Game } from "./api";
import { API_URL } from "./auth-api";

/** Fields the moderator edits. Relations are passed as IDs. */
export type GameInput = {
  title: string;
  release_year: number;
  developer: number;
  publisher: number | null;
  genres: number[];
  description: string;
  age_rating: string;
  steam_appid: number | null;
  related_games: number[];
};

export type GameFieldErrors = Record<string, string[]>;

/** Failure returned by the game API, with the HTTP status and field errors. */
export class GameApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors: GameFieldErrors = {},
  ) {
    super(message);
    this.name = "GameApiError";
  }
}

function readDetail(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }

  const detail = (payload as Record<string, unknown>).detail;
  return typeof detail === "string" ? detail : undefined;
}

function readFieldErrors(payload: unknown): GameFieldErrors {
  if (!payload || typeof payload !== "object") {
    return {};
  }

  const errors: GameFieldErrors = {};

  for (const [field, value] of Object.entries(
    payload as Record<string, unknown>,
  )) {
    if (field === "detail" || field === "code") {
      continue;
    }

    if (Array.isArray(value)) {
      const messages = value.filter(
        (item): item is string => typeof item === "string",
      );

      if (messages.length > 0) {
        errors[field] = messages;
      }
    } else if (typeof value === "string" && value) {
      errors[field] = [value];
    }
  }

  return errors;
}

async function request<T>(
  path: string,
  init: RequestInit,
  access: string,
): Promise<T> {
  const isFormData = init.body instanceof FormData;

  let response: Response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${access}`,
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
      },
      cache: "no-store",
    });
  } catch {
    throw new GameApiError(
      0,
      `Не удалось подключиться к API по адресу ${API_URL}`,
    );
  }

  let payload: unknown = null;

  try {
    payload = await response.json();
  } catch {
    // DELETE returns 204 with no body; some errors may be non-JSON too.
  }

  if (!response.ok) {
    throw new GameApiError(
      response.status,
      readDetail(payload) ?? `API вернул ошибку ${response.status}.`,
      readFieldErrors(payload),
    );
  }

  return payload as T;
}

function writePayload(input: GameInput) {
  return {
    title: input.title,
    release_year: input.release_year,
    developer: input.developer,
    publisher: input.publisher,
    genres: input.genres,
    description: input.description,
    age_rating: input.age_rating,
    steam_appid: input.steam_appid,
    related_games: input.related_games,
  };
}

/** Creates a card. A cover, when present, goes in the same multipart request. */
export function createGame(
  input: GameInput,
  cover: File | null,
  access: string,
): Promise<Game> {
  const body = new FormData();

  body.set("title", input.title);
  body.set("release_year", String(input.release_year));
  body.set("developer", String(input.developer));
  body.set("description", input.description);
  body.set("age_rating", input.age_rating);

  if (input.publisher !== null) {
    body.set("publisher", String(input.publisher));
  }

  for (const genre of input.genres) {
    body.append("genres", String(genre));
  }

  for (const related of input.related_games) {
    body.append("related_games", String(related));
  }

  if (input.steam_appid !== null) {
    body.set("steam_appid", String(input.steam_appid));
  }

  if (cover) {
    body.set("cover", cover);
  }

  return request<Game>("/api/games/", { method: "POST", body }, access);
}

/** Changes every editable field; the slug is left untouched by the backend. */
export function updateGame(
  slug: string,
  input: GameInput,
  access: string,
): Promise<Game> {
  return request<Game>(
    `/api/games/${encodeURIComponent(slug)}/`,
    { method: "PATCH", body: JSON.stringify(writePayload(input)) },
    access,
  );
}

/** Replaces only the cover, after the text fields have been saved. */
export function updateGameCover(
  slug: string,
  cover: File,
  access: string,
): Promise<Game> {
  const body = new FormData();
  body.set("cover", cover);

  return request<Game>(
    `/api/games/${encodeURIComponent(slug)}/`,
    { method: "PATCH", body },
    access,
  );
}

/** Deletes a card; the backend cascades the related links. */
export async function deleteGame(slug: string, access: string): Promise<void> {
  await request<null>(
    `/api/games/${encodeURIComponent(slug)}/`,
    { method: "DELETE" },
    access,
  );
}
