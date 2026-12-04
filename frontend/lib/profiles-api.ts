/**
 * Server-side client for the profile list endpoints.
 *
 * The access token lives in an HttpOnly cookie: Server Actions read it and
 * pass it here. Reads stay in `lib/api.ts` (`getUserProfile`).
 */

import type { GameBrief, ProfileGameKind, UserProfile } from "./api";
import { API_URL } from "./auth-api";

export type ProfileGameEntry = {
  id: number;
  kind: ProfileGameKind;
  added_at: string;
  game: GameBrief;
};

/** Field errors in the shape DRF returns them: `{ field: ["message"] }`. */
export type ProfileFieldErrors = Record<string, string[]>;

/** Failure returned by the profile API, with the status and field errors. */
export class ProfileApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors: ProfileFieldErrors = {},
  ) {
    super(message);
    this.name = "ProfileApiError";
  }
}

function readDetail(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }

  const detail = (payload as Record<string, unknown>).detail;
  return typeof detail === "string" ? detail : undefined;
}

function readFieldErrors(payload: unknown): ProfileFieldErrors {
  if (!payload || typeof payload !== "object") {
    return {};
  }

  const errors: ProfileFieldErrors = {};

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
    throw new ProfileApiError(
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
    throw new ProfileApiError(
      response.status,
      readDetail(payload) ?? `API вернул ошибку ${response.status}.`,
      readFieldErrors(payload),
    );
  }

  return payload as T;
}

/** Adds one game to the current user's favorite or recent list. */
export function addProfileGame(
  gameId: number,
  kind: ProfileGameKind,
  access: string,
): Promise<ProfileGameEntry> {
  return request<ProfileGameEntry>(
    "/api/profile/games/",
    {
      method: "POST",
      body: JSON.stringify({ game: gameId, kind }),
    },
    access,
  );
}

/** Removes a game from one list; the backend answers 204 idempotently. */
export async function removeProfileGame(
  slug: string,
  kind: ProfileGameKind,
  access: string,
): Promise<void> {
  await request<null>(
    `/api/profile/games/${kind}/${encodeURIComponent(slug)}/`,
    { method: "DELETE" },
    access,
  );
}

/** Saves the current user's «о себе» text. */
export function updateProfile(
  bio: string,
  access: string,
): Promise<UserProfile> {
  return request<UserProfile>(
    "/api/profile/",
    {
      method: "PATCH",
      body: JSON.stringify({ bio }),
    },
    access,
  );
}

/** Uploads or replaces the avatar; returns the updated public profile. */
export function uploadAvatar(
  file: File,
  access: string,
): Promise<UserProfile> {
  const body = new FormData();
  body.append("avatar", file);

  return request<UserProfile>(
    "/api/profile/avatar/",
    { method: "PATCH", body },
    access,
  );
}

/** Removes the avatar; returns the updated public profile. */
export function resetAvatar(access: string): Promise<UserProfile> {
  return request<UserProfile>(
    "/api/profile/avatar/",
    { method: "DELETE" },
    access,
  );
}

/** Blocks another user's profile as a moderator. */
export function blockProfile(
  username: string,
  reason: string,
  access: string,
): Promise<UserProfile> {
  return request<UserProfile>(
    `/api/users/${encodeURIComponent(username)}/block/`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
    access,
  );
}

/** Lifts a block; the backend is idempotent when the user is not blocked. */
export function unblockProfile(
  username: string,
  access: string,
): Promise<UserProfile> {
  return request<UserProfile>(
    `/api/users/${encodeURIComponent(username)}/unblock/`,
    { method: "POST" },
    access,
  );
}
