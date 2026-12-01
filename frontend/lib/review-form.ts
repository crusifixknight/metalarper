/** Shared review form state used by the Server Actions and client forms. */

export type ReviewFieldErrors = {
  rating?: string;
  text?: string;
  form?: string;
};

export type ReviewFormState = {
  status: "idle" | "success" | "error";
  fieldErrors: ReviewFieldErrors;
};

export const EMPTY_REVIEW_FORM_STATE: ReviewFormState = {
  status: "idle",
  fieldErrors: {},
};

/** Replies are shorter than reviews; the backend enforces the same limit. */
export const MAX_REPLY_LENGTH = 2000;

export type ReplyFieldErrors = {
  text?: string;
  form?: string;
};

export type ReplyFormState = {
  status: "idle" | "success" | "error";
  fieldErrors: ReplyFieldErrors;
};

export const EMPTY_REPLY_FORM_STATE: ReplyFormState = {
  status: "idle",
  fieldErrors: {},
};

/** Result of a delete request, shown by the client card. */
export type ReviewActionResult = {
  ok: boolean;
  error?: string;
};

/** Russian plural form for «рецензия / рецензии / рецензий». */
export function formatReviewCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} рецензия`;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} рецензии`;
  }

  return `${count} рецензий`;
}
