import Image from "next/image";
import Link from "next/link";

import DeleteGameButton from "@/components/moderator/DeleteGameButton";
import { resolveCoverUrl, type Game } from "@/lib/api";

type GamesTableProps = {
  games: Game[];
  query: string;
  total: number;
};

/** Read-only list of every game card with a client-side title search. */
export default function GamesTable({ games, query, total }: GamesTableProps) {
  if (games.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-gray-300 p-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        {query
          ? "По запросу ничего не найдено."
          : "В каталоге пока нет ни одной игры."}
      </div>
    );
  }

  return (
    <>
      <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">
        {query
          ? `Найдено ${games.length.toLocaleString("ru-RU")} из ${total.toLocaleString("ru-RU")}.`
          : `Всего игр: ${total.toLocaleString("ru-RU")}.`}
      </p>

      <div className="overflow-x-auto rounded-md border border-gray-200 dark:border-gray-800">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500 dark:bg-gray-900 dark:text-gray-400">
            <tr>
              <th className="px-3 py-2 font-semibold">Обложка</th>
              <th className="px-3 py-2 font-semibold">Название</th>
              <th className="px-3 py-2 font-semibold">Slug</th>
              <th className="px-3 py-2 font-semibold">Год</th>
              <th className="px-3 py-2 font-semibold">Студия</th>
              <th className="px-3 py-2 font-semibold">Издатель</th>
              <th className="px-3 py-2 font-semibold">Жанры</th>
              <th className="px-3 py-2 font-semibold">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
            {games.map((game) => (
              <tr
                key={game.id}
                className="align-middle hover:bg-gray-50 dark:hover:bg-gray-900"
              >
                <td className="px-3 py-2">
                  <Cover game={game} />
                </td>
                <td className="px-3 py-2">
                  <span className="font-medium">{game.title}</span>
                </td>
                <td className="px-3 py-2">
                  <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                    {game.slug}
                  </code>
                </td>
                <td className="px-3 py-2">{game.release_year}</td>
                <td className="px-3 py-2">{game.developer.name}</td>
                <td className="px-3 py-2">
                  {game.publisher ? game.publisher.name : "—"}
                </td>
                <td className="px-3 py-2">
                  {game.genres.length > 0
                    ? game.genres.map((genre) => genre.name).join(", ")
                    : "—"}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href={`/moderator/games/${game.slug}/edit`}
                      className="text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Изменить
                    </Link>
                    <Link
                      href={`/games/${game.slug}`}
                      className="text-gray-600 hover:underline dark:text-gray-400"
                    >
                      Открыть
                    </Link>
                    <DeleteGameButton slug={game.slug} title={game.title} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Cover({ game }: { game: Game }) {
  const cover = resolveCoverUrl(game.cover);

  if (!cover) {
    return (
      <div className="flex h-[60px] w-10 items-center justify-center rounded bg-gray-200 text-center text-[10px] leading-tight text-gray-500 dark:bg-gray-800 dark:text-gray-400">
        Нет
      </div>
    );
  }

  return (
    <Image
      src={cover}
      alt={`Обложка игры ${game.title}`}
      width={40}
      height={60}
      className="h-[60px] w-10 rounded object-cover"
    />
  );
}
