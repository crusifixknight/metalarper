"use server";

import { revalidatePath } from "next/cache";

import {
  MODERATION_REASON_MAX,
  MODERATION_REASON_MIN,
  type ModerationActionResult,
} from "@/lib/moderation-form";
import { blockProfile, unblockProfile, ProfileApiError } from "@/lib/profiles-api";
import { moderateReview, ReviewApiError } from "@/lib/reviews-api";
import { SessionExpiredError, withAccessToken } from "@/lib/server-access";

type ParsedReason =
  | { ok: true; value: string }
  | { ok: false; error: string };

/** The reason is mandatory for deletions and blocks. */
function parseReason(reason: string): ParsedReason {
  const value = reason.trim();

  if (value.length < MODERATION_REASON_MIN) {
    return {
      ok: false,
      error: `Укажите причину: минимум ${MODERATION_REASON_MIN} символа.`,
    };
  }

  if (value.length > MODERATION_REASON_MAX) {
    return {
      ok: false,
      error: `Причина не должна превышать ${MODERATION_REASON_MAX} символов.`,
    };
  }

  return { ok: true, value };
}

function describeFailure(
  error: unknown,
  notFound: string,
): string {
  if (error instanceof SessionExpiredError) {
    return error.message;
  }

  if (error instanceof ReviewApiError || error instanceof ProfileApiError) {
    if (error.status === 401) {
      return "Сессия истекла. Войдите снова.";
    }

    if (error.status === 0) {
      return error.message;
    }

    if (error.status === 403) {
      return "Недостаточно прав. Действие доступно только модераторам.";
    }

    if (error.status === 404) {
      return notFound;
    }

    if (error.status === 400) {
      const reasonField = error.fieldErrors.reason;

      if (reasonField) {
        return Array.isArray(reasonField)
          ? reasonField.join(" ")
          : reasonField;
      }

      if (/already blocked/i.test(error.message)) {
        return "Пользователь уже заблокирован.";
      }

      if (/moderators cannot be blocked/i.test(error.message)) {
        return "Нельзя заблокировать модератора.";
      }

      if (/yourself/i.test(error.message)) {
        return "Нельзя заблокировать самого себя.";
      }
    }

    return error.message;
  }

  return "Не удалось выполнить действие. Попробуйте позже.";
}

/** Soft-deletes another user's review with a mandatory reason. */
export async function moderateDeleteReviewAction(
  reviewId: number,
  slug: string,
  reason: string,
): Promise<ModerationActionResult> {
  const parsed = parseReason(reason);

  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  try {
    await withAccessToken((access) =>
      moderateReview(reviewId, parsed.value, access),
    );
  } catch (error) {
    return {
      ok: false,
      error: describeFailure(
        error,
        "Рецензия не найдена или уже удалена.",
      ),
    };
  }

  revalidatePath(`/games/${slug}`);
  return { ok: true };
}

/** Blocks another user's profile with a mandatory reason. */
export async function blockUserAction(
  username: string,
  reason: string,
): Promise<ModerationActionResult> {
  const parsed = parseReason(reason);

  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  try {
    await withAccessToken((access) =>
      blockProfile(username, parsed.value, access),
    );
  } catch (error) {
    return {
      ok: false,
      error: describeFailure(error, "Пользователь не найден."),
    };
  }

  revalidatePath(`/users/${username}`);
  return { ok: true };
}

/** Lifts a block from another user's profile. */
export async function unblockUserAction(
  username: string,
): Promise<ModerationActionResult> {
  try {
    await withAccessToken((access) => unblockProfile(username, access));
  } catch (error) {
    return {
      ok: false,
      error: describeFailure(error, "Пользователь не найден."),
    };
  }

  revalidatePath(`/users/${username}`);
  return { ok: true };
}
