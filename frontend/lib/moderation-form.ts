/** Shared limits and result types for moderator actions. */

/** Minimum length of a deletion or blocking reason. */
export const MODERATION_REASON_MIN = 3;

/** The backend stores reasons of at most 500 characters. */
export const MODERATION_REASON_MAX = 500;

/** Result of a moderator action rendered next to the form. */
export type ModerationActionResult = {
  ok: boolean;
  error?: string;
};
