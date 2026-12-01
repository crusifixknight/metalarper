import Link from "next/link";

import GamesTable from "@/components/moderator/GamesTable";
import { ApiError, getAllGames, type Game } from "@/lib/api";

/** The list reads search params and fresh API data, so it may block. */
export const instant = false;

type ModeratorGamesPageProps = {
  searchParams: Promise<{ q?: string | string[]; notice?: string | string[] }>;
};

const NOTICE_MESSAGES: Record<string, string> = {
  updated: "Карточка сохранена.",
  created: "Карточка создана.",
  deleted: "Карточка удалена.",
};

/**
 * The panel list shows every card at once: the catalog is small and the
 * moderator needs to find a game across pages.
 */
export default async function ModeratorGamesPage({
  searchParams,
}: ModeratorGamesPageProps) {
  const params = await searchParams;
  const rawQuery = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (rawQuery ?? "").trim();
  const rawNotice = Array.isArray(params.notice)
    ? params.notice[0]
    : params.notice;
  const notice =
    rawNotice && rawNotice in NOTICE_MESSAGES ? rawNotice : null;

  let games: Game[];

  try {
    games = await getAllGames();
  } catch (error) {
    return <GamesError error={error} />;
  }

  const normalizedQuery = query.toLowerCase();
  const visibleGames = normalizedQuery
    ? games.filter((game) =>
        [game.title, game.slug, game.developer.name].some((value) =>
          value.toLowerCase().includes(normalizedQuery),
        ),
      )
    : games;

  return (
    <section>
      {notice && (
        <p
          role="status"
          className="mb-4 rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-300"
        >
          {NOTICE_MESSAGES[notice]}
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form
          action="/moderator/games"
          method="get"
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
        >
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Название, slug или студия"
            aria-label="Поиск игры"
            className="min-w-[12rem] flex-1 rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900"
          />
          <button
            type="submit"
            className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            Найти
          </button>
          {query && (
            <Link
              href="/moderator/games"
              className="text-blue-600 hover:underline dark:text-blue-400"
            >
              Сбросить
            </Link>
          )}
        </form>
        <Link
          href="/moderator/games/new"
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Создать игру
        </Link>
      </div>

      <GamesTable games={visibleGames} query={query} total={games.length} />
    </section>
  );
}

function GamesError({ error }: { error: unknown }) {
  return (
    <div className="rounded-md border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
      <p className="mb-1 font-semibold">Не удалось загрузить игры.</p>
      <p>
        {error instanceof ApiError && error.status === 0
          ? "Проверьте, что бэкенд запущен, и повторите попытку."
          : error instanceof Error
            ? error.message
            : "Неизвестная ошибка при запросе к API."}
      </p>
      <Link
        href="/moderator/games"
        className="mt-3 inline-block text-blue-700 hover:underline dark:text-blue-300"
      >
        Попробовать снова
      </Link>
    </div>
  );
}
