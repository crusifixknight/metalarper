"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { refreshSession } from "@/lib/auth-api";
import {
  MAX_REPLY_LENGTH,
  type ReplyFieldErrors,
  type ReplyFormState,
  type ReviewActionResult,
  type ReviewFieldErrors,
  type ReviewFormState,
} from "@/lib/review-form";
import {
  ReviewApiError,
  addStamp,
  createReply,
  createReview,
  deleteReply,
  deleteReview,
  removeStamp,
  updateReply,
  updateReview,
  type ReplyInput,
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

type ParsedReply =
  | { ok: true; input: ReplyInput }
  | { ok: false; fieldErrors: ReplyFieldErrors };

/** Reply text is required and shorter than a review. */
function parseReplyForm(formData: FormData): ParsedReply {
  const text = String(formData.get("text") ?? "").trim();

  if (!text) {
    return { ok: false, fieldErrors: { text: "Напишите текст ответа." } };
  }

  if (text.length > MAX_REPLY_LENGTH) {
    return {
      ok: false,
      fieldErrors: {
        text: `Ответ не должен превышать ${MAX_REPLY_LENGTH} символов.`,
      },
    };
  }

  return { ok: true, input: { text } };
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

function describeReplyFailure(
  error: unknown,
  notFoundMessage = "Ответ не найден. Возможно, его уже удалили.",
): ReplyFieldErrors {
  if (error instanceof ReviewApiError) {
    if (error.status === 401) {
      return { form: "Сессия истекла. Войдите снова." };
    }

    if (error.status === 0) {
      return { form: error.message };
    }

    if (error.status === 404) {
      return { form: notFoundMessage };
    }

    if (error.fieldErrors.text) {
      return { text: error.fieldErrors.text };
    }

    return { form: error.message };
  }

  return { form: "Не удалось сохранить ответ. Попробуйте позже." };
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

export async function createReplyAction(
  reviewId: number,
  slug: string,
  _previousState: ReplyFormState,
  formData: FormData,
): Promise<ReplyFormState> {
  const parsed = parseReplyForm(formData);

  if (!parsed.ok) {
    return { status: "error", fieldErrors: parsed.fieldErrors };
  }

  try {
    await withAccessToken((access) =>
      createReply(reviewId, access, parsed.input),
    );
  } catch (error) {
    return {
      status: "error",
      fieldErrors: describeReplyFailure(
        error,
        "Рецензия не найдена. Обновите страницу.",
      ),
    };
  }

  revalidatePath(`/games/${slug}`);
  return { status: "success", fieldErrors: {} };
}

export async function updateReplyAction(
  replyId: number,
  slug: string,
  _previousState: ReplyFormState,
  formData: FormData,
): Promise<ReplyFormState> {
  const parsed = parseReplyForm(formData);

  if (!parsed.ok) {
    return { status: "error", fieldErrors: parsed.fieldErrors };
  }

  try {
    await withAccessToken((access) =>
      updateReply(replyId, access, parsed.input),
    );
  } catch (error) {
    return { status: "error", fieldErrors: describeReplyFailure(error) };
  }

  revalidatePath(`/games/${slug}`);
  return { status: "success", fieldErrors: {} };
}

/** Deletes the current user's reply. The API rejects other users' replies. */
export async function deleteReplyAction(
  replyId: number,
  slug: string,
): Promise<ReviewActionResult> {
  try {
    await withAccessToken((access) => deleteReply(replyId, access));
  } catch (error) {
    const fieldErrors = describeReplyFailure(error);

    return {
      ok: false,
      error: fieldErrors.form ?? "Не удалось удалить ответ.",
    };
  }

  revalidatePath(`/games/${slug}`);
  return { ok: true };
}

function describeStampAddFailure(error: unknown): string {
  if (error instanceof ReviewApiError) {
    if (error.status === 401) {
      return "Сессия истекла. Войдите снова.";
    }

    if (error.status === 0) {
      return error.message;
    }

    if (error.status === 404) {
      return "Рецензия не найдена. Обновите страницу.";
    }

    if (error.status === 400) {
      if (/own review/i.test(error.message)) {
        return "Нельзя поставить штамп своей рецензии.";
      }

      if (error.fieldErrors.stamp) {
        return "Такой штамп не найден.";
      }
    }

    return "Не удалось добавить штамп.";
  }

  return "Не удалось добавить штамп. Попробуйте позже.";
}

function describeStampRemoveFailure(error: unknown): string {
  if (error instanceof ReviewApiError) {
    if (error.status === 401) {
      return "Сессия истекла. Войдите снова.";
    }

    if (error.status === 0) {
      return error.message;
    }

    if (error.status === 404) {
      return "Штамп уже убран.";
    }

    return "Не удалось убрать штамп.";
  }

  return "Не удалось убрать штамп. Попробуйте позже.";
}

/** Adds one installation of a catalog stamp to a review. */
export async function addStampAction(
  reviewId: number,
  stampId: number,
  slug: string,
): Promise<ReviewActionResult> {
  try {
    await withAccessToken((access) => addStamp(reviewId, stampId, access));
  } catch (error) {
    return { ok: false, error: describeStampAddFailure(error) };
  }

  revalidatePath(`/games/${slug}`);
  return { ok: true };
}

/** Removes one installation of the current user's stamp from a review. */
export async function removeStampAction(
  reviewId: number,
  stampId: number,
  slug: string,
): Promise<ReviewActionResult> {
  try {
    await withAccessToken((access) => removeStamp(reviewId, stampId, access));
  } catch (error) {
    return { ok: false, error: describeStampRemoveFailure(error) };
  }

  revalidatePath(`/games/${slug}`);
  return { ok: true };
}
