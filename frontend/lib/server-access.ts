/**
 * Authenticated server requests with a single access-token refresh.
 *
 * `proxy.ts` renews the token before rendering, but a Server Action can still
 * race the expiry. On a `401` the access token is renewed from the refresh
 * cookie and the request is retried once.
 *
 * The helper writes a cookie when it refreshes, so call it from Server Actions
 * (or Route Handlers), not from Server Components.
 */

import { AuthApiError, refreshSession } from "./auth-api";
import {
  getAccessToken,
  getRefreshToken,
  setAccessCookie,
} from "./session";

/** The session cannot be renewed: the user has to sign in again. */
export class SessionExpiredError extends Error {
  constructor(message = "Сессия истекла. Войдите снова.") {
    super(message);
    this.name = "SessionExpiredError";
  }
}

/** Reads the HTTP status from any API client error shape. */
function hasStatus(error: unknown, status: number): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { status?: unknown }).status === status
  );
}

async function renewAccess(): Promise<string> {
  const refresh = await getRefreshToken();

  if (!refresh) {
    throw new SessionExpiredError();
  }

  try {
    const { access } = await refreshSession(refresh);
    await setAccessCookie(access);
    return access;
  } catch (error) {
    if (error instanceof AuthApiError && error.status === 401) {
      throw new SessionExpiredError();
    }

    throw error;
  }
}

/**
 * Runs an authenticated request, renewing the access token once when the
 * backend answers `401`.
 */
export async function withAccessToken<T>(
  request: (access: string) => Promise<T>,
): Promise<T> {
  let access = await getAccessToken();

  if (!access) {
    access = await renewAccess();
  }

  try {
    return await request(access);
  } catch (error) {
    if (!hasStatus(error, 401)) {
      throw error;
    }

    access = await renewAccess();
    return request(access);
  }
}
