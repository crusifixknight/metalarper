"use client";

import Image from "next/image";
import { useEffect, useState, useTransition } from "react";

import {
  addProfileGameAction,
  searchProfileGamesAction,
} from "@/app/actions/profile";
import {
  resolveCoverUrl,
  type GameBrief,
  type ProfileGameKind,
} from "@/lib/api";

const KIND_LABELS: Record<ProfileGameKind, string> = {
  favorite: "В избранное",
  recent: "Недавно играл",
};

const KINDS: ProfileGameKind[] = ["favorite", "recent"];

type ProfileGamePickerProps = {
  favoriteIds: number[];
  recentIds: number[];
};

/**
 * Owner-only catalog search: finds a game by title and adds it to one of the
 * two lists. The lists themselves are updated through the Server Action and a
 * route revalidation, so the picker only tracks the immediate feedback.
 */
export default function ProfileGamePicker({
  favoriteIds,
  recentIds,
}: ProfileGamePickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GameBrief[]>([]);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    const search = query.trim();

    if (!search) {
      return;
    }

    let cancelled = false;

    const timer = setTimeout(async () => {
      setSearching(true);
      const games = await searchProfileGamesAction(search);

      if (!cancelled) {
        setResults(games);
        setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  function isAdded(gameId: number, kind: ProfileGameKind): boolean {
    return (kind === "favorite" ? favoriteIds : recentIds).includes(gameId);
  }

  function handleAdd(game: GameBrief, kind: ProfileGameKind) {
    const key = `${game.id}:${kind}`;

    setMessage(null);
    setBusyKey(key);
    startTransition(async () => {
      const result = await addProfileGameAction(game.id, kind);

      setBusyKey(null);

      if (!result.ok) {
        setMessage(result.error ?? "Не удалось добавить игру.");
      }
    });
  }

  const search = query.trim();

  return (
    <section className="mt-6 rounded border border-gray-200 p-4 dark:border-gray-800">
      <h2 className="mb-1 text-sm font-semibold">Добавить игру в списки</h2>
      <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
        Найдите игру по названию и добавьте её в избранное или в недавние.
      </p>

      <label className="sr-only" htmlFor="profile-game-search">
        Поиск игры по названию
      </label>
      <input
        id="profile-game-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Название игры"
        className="w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-900"
      />

      {message && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {message}
        </p>
      )}

      {search && (
        <div className="mt-3">
          {searching ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">Ищем…</p>
          ) : results.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Ничего не найдено.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {results.map((game) => {
                const cover = resolveCoverUrl(game.cover);

                return (
                  <li
                    key={game.id}
                    className="flex flex-wrap items-center gap-3 py-2"
                  >
                    <div className="relative h-12 w-8 shrink-0 overflow-hidden rounded bg-gray-200">
                      {cover && (
                        <Image
                          src={cover}
                          alt=""
                          width={32}
                          height={48}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">
                        {game.title}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {game.release_year}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {KINDS.map((kind) => {
                        const key = `${game.id}:${kind}`;
                        const done = isAdded(game.id, kind);
                        const pending = busyKey === key;

                        return (
                          <button
                            key={kind}
                            type="button"
                            onClick={() => handleAdd(game, kind)}
                            disabled={done || pending}
                            className="rounded border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                          >
                            {done
                              ? "Добавлено"
                              : pending
                                ? "Добавляем…"
                                : KIND_LABELS[kind]}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
