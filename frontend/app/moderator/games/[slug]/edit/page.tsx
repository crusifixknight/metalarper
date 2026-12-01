import Link from "next/link";
import { notFound } from "next/navigation";

import GameForm from "@/components/moderator/GameForm";
import {
  ApiError,
  getAllGames,
  getFacets,
  getGame,
  type CatalogFacets,
  type Game,
} from "@/lib/api";

/** The page reads the session, params and fresh API data. */
export const instant = false;

type EditGamePageProps = {
  params: Promise<{ slug: string }>;
};

type EditGameData = {
  game: Game;
  facets: CatalogFacets;
  games: Game[];
};

export default async function EditGamePage({ params }: EditGamePageProps) {
  const { slug } = await params;

  let data: EditGameData;

  try {
    const game = await getGame(slug);
    const [facets, games] = await Promise.all([getFacets(), getAllGames()]);
    data = { game, facets, games };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }

    return <LoadError error={error} />;
  }

  const { game, facets, games } = data;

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
          <h2 className="mt-1 text-lg font-bold">
            Редактирование: {game.title}
          </h2>
        </div>
      </div>

      <GameForm
        mode="edit"
        game={game}
        developers={facets.developers}
        genres={facets.genres}
        relatedGames={games.filter((item) => item.id !== game.id)}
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
