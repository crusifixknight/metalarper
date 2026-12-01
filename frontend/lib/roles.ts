/**
 * UI-level moderator role.
 *
 * The backend is the only authority on writes: it checks the Django model
 * permissions and returns `403` when they are missing. This module only
 * decides whether to show the moderator badge and the panel, so the list of
 * names stays on the server and never reaches the browser bundle.
 */

const MODERATOR_USERNAMES = new Set(
  (process.env.MODERATOR_USERNAMES ?? "")
    .split(",")
    .map((username) => username.trim().toLowerCase())
    .filter(Boolean),
);

/** Compares a username with the comma-separated `MODERATOR_USERNAMES` list. */
export function isModeratorUsername(username: string): boolean {
  return MODERATOR_USERNAMES.has(username.trim().toLowerCase());
}

/** Convenience wrapper that accepts a missing user. */
export function isModerator(
  user: { username: string } | null | undefined,
): boolean {
  return Boolean(user && isModeratorUsername(user.username));
}
