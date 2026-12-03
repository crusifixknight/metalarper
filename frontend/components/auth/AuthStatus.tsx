import Link from "next/link";

import { logoutAction } from "@/app/actions/auth";
import AuthMenu from "@/components/auth/AuthMenu";
import RoleBadge from "@/components/RoleBadge";
import UserAvatar from "@/components/UserAvatar";
import { isModerator } from "@/lib/roles";
import { getCurrentUser } from "@/lib/session";

/**
 * Server part of the header auth block.
 *
 * Reads the session cookie, so it must stay inside a `<Suspense>` boundary:
 * the rest of the layout can then prerender into the static shell.
 */
export default async function AuthStatus() {
  const user = await getCurrentUser();

  if (!user) {
    return <AuthMenu />;
  }

  const moderator = isModerator(user);

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-3 text-sm">
      <UserAvatar
        username={user.username}
        avatar={user.avatar}
        size={32}
      />
      <Link
        href={`/users/${encodeURIComponent(user.username)}`}
        className="max-w-[12rem] truncate font-medium text-gray-700 hover:underline dark:text-gray-200"
        title={user.username}
      >
        {user.username}
      </Link>
      {moderator && <RoleBadge />}
      {moderator && (
        <Link
          href="/moderator/games"
          className="rounded border border-amber-300 px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-950"
        >
          Панель
        </Link>
      )}
      <form action={logoutAction}>
        <button
          type="submit"
          className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          Выйти
        </button>
      </form>
    </div>
  );
}

/** Placeholder shown while the session cookie is being read. */
export function AuthStatusSkeleton() {
  return (
    <div
      aria-hidden
      className="h-8 w-24 animate-pulse rounded bg-gray-200 dark:bg-gray-800"
    />
  );
}
