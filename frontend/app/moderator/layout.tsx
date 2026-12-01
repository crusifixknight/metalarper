import Link from "next/link";
import type { ReactNode } from "react";

import { requireModerator } from "@/lib/moderator";

/**
 * The guard reads the session cookie, so the whole panel renders per request.
 * `instant = false` opts this segment out of the static-shell requirement.
 */
export const instant = false;

export default async function ModeratorLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireModerator();

  return (
    <main className="mx-auto w-full max-w-7xl p-4 font-sans text-sm">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-gray-200 pb-3 dark:border-gray-800">
        <div>
          <h1 className="text-xl font-bold">Панель модератора</h1>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Управление карточками игр каталога.
          </p>
        </div>
        <Link
          href="/"
          className="text-blue-600 hover:underline dark:text-blue-400"
        >
          ← В каталог
        </Link>
      </div>

      <nav className="mb-4 flex flex-wrap gap-4 border-b border-gray-200 pb-2 dark:border-gray-800">
        <Link
          href="/moderator/games"
          className="font-medium text-gray-700 hover:text-blue-600 dark:text-gray-200 dark:hover:text-blue-400"
        >
          Игры
        </Link>
      </nav>

      {children}
    </main>
  );
}
