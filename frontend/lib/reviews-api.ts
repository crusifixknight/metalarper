/**
 * Server-side client for the review endpoints.
 *
 * The access token lives in an HttpOnly cookie: Server Actions read it and
 * pass it here. Nothing in this module runs in the browser.
 */

import { API_URL, type Review, type ReviewReply, type ReviewStamp } from "./api";

export type ReviewInput = {
  rating: number;
  text: string;
};

export type ReplyInput = {
  text: string;
};

/** Field errors in the shape DRF returns them: `{ field: ["message"] }`. */
type FieldErrors = Record<string, string>;

export class ReviewApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors: FieldErrors = {},
  ) {
    super(message);
    this.name = "ReviewApiError";
  }
}

function readDetail(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }

  const detail = (payload as Record<string, unknown>).detail;
  return typeof detail === "string" ? detail : undefined;
}

function readFieldErrors(payload: unknown): FieldErrors {
  if (!payload || typeof payload !== "object") {
    return {};
  }

  const errors: FieldErrors = {};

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
        errors[field] = messages.join(" ");
      }
    } else if (typeof value === "string" && value) {
      errors[field] = value;
    }
  }

  return errors;
}

async function request<T>(
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  access: string,
  body?: Record<string, unknown>,
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${access}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ReviewApiError(
      0,
      `Не удалось подключиться к API по адресу ${API_URL}.`,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;

  try {
    payload = await response.json();
  } catch {
    // The API may return an empty or non-JSON body on some errors.
  }

  if (!response.ok) {
    throw new ReviewApiError(
      response.status,
      readDetail(payload) ?? `API вернул ошибку ${response.status}.`,
      readFieldErrors(payload),
    );
  }

  return payload as T;
}

export function createReview(
  slug: string,
  access: string,
  input: ReviewInput,
): Promise<Review> {
  return request<Review>(
    "POST",
    `/api/games/${encodeURIComponent(slug)}/reviews/`,
    access,
    input,
  );
}

export function updateReview(
  reviewId: number,
  access: string,
  input: ReviewInput,
): Promise<Review> {
  return request<Review>(
    "PATCH",
    `/api/reviews/${reviewId}/`,
    access,
    input,
  );
}

export function deleteReview(
  reviewId: number,
  access: string,
): Promise<void> {
  return request<void>("DELETE", `/api/reviews/${reviewId}/`, access);
}

/** Soft-deletes another user's review as a moderator. */
export function moderateReview(
  reviewId: number,
  reason: string,
  access: string,
): Promise<void> {
  return request<void>(
    "POST",
    `/api/reviews/${reviewId}/moderation/`,
    access,
    { reason },
  );
}

export function createReply(
  reviewId: number,
  access: string,
  input: ReplyInput,
): Promise<ReviewReply> {
  return request<ReviewReply>(
    "POST",
    `/api/reviews/${reviewId}/replies/`,
    access,
    input,
  );
}

export function updateReply(
  replyId: number,
  access: string,
  input: ReplyInput,
): Promise<ReviewReply> {
  return request<ReviewReply>(
    "PATCH",
    `/api/replies/${replyId}/`,
    access,
    input,
  );
}

export function deleteReply(
  replyId: number,
  access: string,
): Promise<void> {
  return request<void>("DELETE", `/api/replies/${replyId}/`, access);
}

export function addStamp(
  reviewId: number,
  stampId: number,
  access: string,
): Promise<ReviewStamp> {
  return request<ReviewStamp>(
    "POST",
    `/api/reviews/${reviewId}/stamps/`,
    access,
    { stamp: stampId },
  );
}

/** Removes one installation of the current user's stamp. */
export function removeStamp(
  reviewId: number,
  stampId: number,
  access: string,
): Promise<void> {
  return request<void>(
    "DELETE",
    `/api/reviews/${reviewId}/stamps/${stampId}/`,
    access,
  );
}
