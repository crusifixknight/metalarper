/** Shared profile state used by the Server Actions and client components. */

/** Result of a list mutation shown by the profile controls. */
export type ProfileActionResult = {
  ok: boolean;
  error?: string;
};

/** Result of an avatar upload or reset; rendered next to the form. */
export type AvatarFormState = {
  status: "idle" | "error" | "success";
  error?: string;
};

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_ACCEPT = "image/jpeg,image/png,image/webp";

/** Human-readable size limit used in hints and error messages. */
export const AVATAR_MAX_LABEL = "5 МБ";
