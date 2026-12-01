import Link from "next/link";

import GameForm from "@/components/moderator/GameForm";
import {
  ApiError,
  getAllGames,
  getFacets,
  type CatalogFacets,
  type Game,
} from "@/lib/api";

/** The page reads the session and fresh API data, so it may block. */
export const instant = false;

type NewGameData = {
  facets: CatalogFacets;
  games: Game[];
};

export default async function NewGamePage() {
  let data: NewGameData;

  try {
    const [facets, games] = await Promise.all([getFacets(), getAllGames()]);
    data = { facets, games };
  } catch (error) {
    return <LoadError error={error} />;
  }

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href="/moderator/games"
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            ← К списку игр
          </Link>
          <h2 className="mt-1 text-lg font-bold">Новая карточка игры</h2>
        </div>
      </div>

      <GameForm
        mode="create"
        developers={data.facets.developers}
        genres={data.facets.genres}
        relatedGames={data.games}
      />
    </section>
  );
}

function LoadError({ error }: { error: unknown }) {
  return (
    <div className="rounded-md border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
      <p className="mb-1 font-semibold">
        Не удалось загрузить данные для формы.
      </p>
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
        Вернуться к списку
      </Link>
    </div>
  );
}
