import { notFound } from "next/navigation";

import type { AuthUser } from "./auth-api";
import { isModerator } from "./roles";
import { getCurrentUser } from "./session";

/**
 * Guard for moderator pages.
 *
 * Non-moderators get a 404 instead of a 403 so the panel does not advertise
 * that it exists. Server Actions repeat this check on their own: forms can be
 * submitted directly and must not rely on the page guard.
 */
export async function requireModerator(): Promise<AuthUser> {
  const user = await getCurrentUser();

  if (!user || !isModerator(user)) {
    notFound();
  }

  return user;
}
