/**
 * UI-level moderator role.
 *
 * The backend is the only authority on writes: it checks the Django model
 * permissions and returns `403` when they are missing. The auth API exposes
 * the resulting `is_moderator` flag, so this module only decides whether to
 * show the moderator badge, the panel and the write controls.
 */

type ModeratorCandidate = { is_moderator?: boolean } | null | undefined;

/** Convenience wrapper that accepts a missing user or an old cookie. */
export function isModerator(user: ModeratorCandidate): boolean {
  return Boolean(user?.is_moderator);
}
