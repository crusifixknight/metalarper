"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { refreshSession } from "@/lib/auth-api";
import type {
  ReviewActionResult,
  ReviewFieldErrors,
  ReviewFormState,
} from "@/lib/review-form";
import {
  ReviewApiError,
  createReview,
  deleteReview,
  updateReview,
  type ReviewInput,
} from "@/lib/reviews-api";
import { ACCESS_COOKIE, REFRESH_COOKIE, setAccessCookie } from "@/lib/session";

const MAX_TEXT_LENGTH = 5000;

type ParsedReview =
  | { ok: true; input: ReviewInput }
  | { ok: false; fieldErrors: ReviewFieldErrors };

/** Validates the form. The rating is mandatory here, even though the API allows 0. */
function parseReviewForm(formData: FormData): ParsedReview {
  const rating = Number.parseInt(String(formData.get("rating") ?? ""), 10);
  const text = String(formData.get("text") ?? "").trim();
  const fieldErrors: ReviewFieldErrors = {};

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    fieldErrors.rating = "Поставьте оценку от 1 до 5 звёзд.";
  }

  if (!text) {
    fieldErrors.text = "Напишите текст рецензии.";
  } else if (text.length > MAX_TEXT_LENGTH) {
    fieldErrors.text = `Текст не должен превышать ${MAX_TEXT_LENGTH} символов.`;
  }

  if (fieldErrors.rating || fieldErrors.text) {
    return { ok: false, fieldErrors };
  }

  return { ok: true, input: { rating, text } };
}

/**
 * Runs a review request with the access token from the session cookie.
 * An expired access token is refreshed once, then the request is retried.
 */
async function withAccessToken<T>(
  run: (access: string) => Promise<T>,
): Promise<T> {
  const store = await cookies();
  const access = store.get(ACCESS_COOKIE)?.value;

  if (!access) {
    throw new ReviewApiError(401, "Требуется вход в аккаунт.");
  }

  try {
    return await run(access);
  } catch (error) {
    if (!(error instanceof ReviewApiError) || error.status !== 401) {
      throw error;
    }

    const refresh = store.get(REFRESH_COOKIE)?.value;

    if (!refresh) {
      throw error;
    }

    let renewed: { access: string };

    try {
      renewed = await refreshSession(refresh);
    } catch {
      throw error;
    }

    await setAccessCookie(renewed.access);
    return run(renewed.access);
  }
}

function describeFailure(error: unknown): ReviewFieldErrors {
  if (error instanceof ReviewApiError) {
    if (error.status === 401) {
      return { form: "Сессия истекла. Войдите снова." };
    }

    if (error.status === 0) {
      return { form: error.message };
    }

    if (error.status === 400 && /already reviewed/i.test(error.message)) {
      return { form: "Вы уже оставили рецензию на эту игру." };
    }

    if (error.fieldErrors.rating || error.fieldErrors.text) {
      return {
        rating: error.fieldErrors.rating,
        text: error.fieldErrors.text,
      };
    }

    return { form: error.message };
  }

  return { form: "Не удалось сохранить рецензию. Попробуйте позже." };
}

export async function createReviewAction(
  slug: string,
  _previousState: ReviewFormState,
  formData: FormData,
): Promise<ReviewFormState> {
  const parsed = parseReviewForm(formData);

  if (!parsed.ok) {
    return { status: "error", fieldErrors: parsed.fieldErrors };
  }

  try {
    await withAccessToken((access) => createReview(slug, access, parsed.input));
  } catch (error) {
    return { status: "error", fieldErrors: describeFailure(error) };
  }

  revalidatePath(`/games/${slug}`);
  return { status: "success", fieldErrors: {} };
}

export async function updateReviewAction(
  reviewId: number,
  slug: string,
  _previousState: ReviewFormState,
  formData: FormData,
): Promise<ReviewFormState> {
  const parsed = parseReviewForm(formData);

  if (!parsed.ok) {
    return { status: "error", fieldErrors: parsed.fieldErrors };
  }

  try {
    await withAccessToken((access) =>
      updateReview(reviewId, access, parsed.input),
    );
  } catch (error) {
    return { status: "error", fieldErrors: describeFailure(error) };
  }

  revalidatePath(`/games/${slug}`);
  return { status: "success", fieldErrors: {} };
}

/** Deletes the current user's review. The API rejects other users' reviews. */
export async function deleteReviewAction(
  reviewId: number,
  slug: string,
): Promise<ReviewActionResult> {
  try {
    await withAccessToken((access) => deleteReview(reviewId, access));
  } catch (error) {
    const fieldErrors = describeFailure(error);

    return {
      ok: false,
      error: fieldErrors.form ?? "Не удалось удалить рецензию.",
    };
  }

  revalidatePath(`/games/${slug}`);
  return { ok: true };
}
