"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useState } from "react";

import { createGameAction, updateGameAction } from "@/app/actions/games";
import {
  resolveCoverUrl,
  type Developer,
  type Game,
  type Genre,
} from "@/lib/api";
import type { GameFormState } from "@/lib/game-form";

/** Same shape as `EMPTY_GAME_FORM_STATE`, kept local to avoid pulling the
 * server-only error mapper into the client bundle. */
const EMPTY_GAME_FORM_STATE: GameFormState = {
  status: "idle",
  fieldErrors: {},
};

const controlClassName =
  "w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900";

const labelClassName =
  "mb-1 block text-xs font-medium text-gray-700 dark:text-gray-200";

const errorClassName = "mt-1 text-xs text-red-600 dark:text-red-400";

const hintClassName = "mt-1 text-xs text-gray-500 dark:text-gray-400";

type GameFormProps = {
  mode: "create" | "edit";
  /** Present only in edit mode. */
  game?: Game;
  developers: Developer[];
  genres: Genre[];
  /** Candidates for the related-games picker; the game itself is excluded. */
  relatedGames: Game[];
};

function toggleId(ids: number[], id: number): number[] {
  return ids.includes(id)
    ? ids.filter((current) => current !== id)
    : [...ids, id];
}

/** Create or edit form for one game card. */
export default function GameForm({
  mode,
  game,
  developers,
  genres,
  relatedGames,
}: GameFormProps) {
  const [state, formAction, isPending] = useActionState(
    mode === "create" ? createGameAction : updateGameAction,
    EMPTY_GAME_FORM_STATE,
  );

  // Controlled fields keep their values when the action returns an error.
  const [title, setTitle] = useState(game?.title ?? "");
  const [releaseYear, setReleaseYear] = useState(
    game ? String(game.release_year) : "",
  );
  const [developer, setDeveloper] = useState(
    game
      ? String(game.developer.id)
      : developers[0]
        ? String(developers[0].id)
        : "",
  );
  const [publisher, setPublisher] = useState(
    game?.publisher ? String(game.publisher.id) : "",
  );
  const [description, setDescription] = useState(game?.description ?? "");
  const [ageRating, setAgeRating] = useState(game?.age_rating ?? "");
  const [steamAppId, setSteamAppId] = useState(
    game?.steam ? String(game.steam.appid) : "",
  );
  const [selectedGenres, setSelectedGenres] = useState<number[]>(
    game?.genres.map((genre) => genre.id) ?? [],
  );
  const [selectedRelated, setSelectedRelated] = useState<number[]>(
    game?.related_games.map((related) => related.id) ?? [],
  );

  const cover = game ? resolveCoverUrl(game.cover) : null;
  const isEdit = mode === "edit" && Boolean(game);

  return (
    <form action={formAction} className="space-y-6">
      {game && <input type="hidden" name="slug" value={game.slug} />}

      {state.formError && (
        <p
          role="alert"
          className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
        >
          {state.formError}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        {/* Main fields */}
        <div className="space-y-4">
          <div>
            <label htmlFor="game-title" className={labelClassName}>
              Название
            </label>
            <input
              id="game-title"
              name="title"
              type="text"
              required
              maxLength={255}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-invalid={Boolean(state.fieldErrors.title)}
              aria-describedby={
                state.fieldErrors.title ? "game-title-error" : undefined
              }
              className={controlClassName}
            />
            {state.fieldErrors.title && (
              <p id="game-title-error" className={errorClassName}>
                {state.fieldErrors.title}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="game-year" className={labelClassName}>
                Год выпуска
              </label>
              <input
                id="game-year"
                name="release_year"
                type="number"
                required
                min={1950}
                max={65535}
                value={releaseYear}
                onChange={(event) => setReleaseYear(event.target.value)}
                aria-invalid={Boolean(state.fieldErrors.release_year)}
                aria-describedby={
                  state.fieldErrors.release_year
                    ? "game-year-error"
                    : undefined
                }
                className={controlClassName}
              />
              {state.fieldErrors.release_year && (
                <p id="game-year-error" className={errorClassName}>
                  {state.fieldErrors.release_year}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="game-developer" className={labelClassName}>
                Студия
              </label>
              <select
                id="game-developer"
                name="developer"
                required
                value={developer}
                onChange={(event) => setDeveloper(event.target.value)}
                aria-invalid={Boolean(state.fieldErrors.developer)}
                aria-describedby={
                  state.fieldErrors.developer
                    ? "game-developer-error"
                    : undefined
                }
                className={controlClassName}
              >
                {developers.length === 0 && (
                  <option value="">Нет доступных студий</option>
                )}
                {developers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {state.fieldErrors.developer && (
                <p id="game-developer-error" className={errorClassName}>
                  {state.fieldErrors.developer}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="game-publisher" className={labelClassName}>
              Издатель
            </label>
            <select
              id="game-publisher"
              name="publisher"
              value={publisher}
              onChange={(event) => setPublisher(event.target.value)}
              aria-invalid={Boolean(state.fieldErrors.publisher)}
              aria-describedby={
                state.fieldErrors.publisher
                  ? "game-publisher-error"
                  : undefined
              }
              className={controlClassName}
            >
              <option value="">Не указан</option>
              {developers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <p className={hintClassName}>
              Оставьте пустым, если издатель совпадает со студией или неизвестен.
            </p>
            {state.fieldErrors.publisher && (
              <p id="game-publisher-error" className={errorClassName}>
                {state.fieldErrors.publisher}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="game-description" className={labelClassName}>
              Описание
            </label>
            <textarea
              id="game-description"
              name="description"
              rows={8}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={controlClassName}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="game-age" className={labelClassName}>
                Возрастной рейтинг
              </label>
              <input
                id="game-age"
                name="age_rating"
                type="text"
                maxLength={32}
                placeholder="Например, 18+ или PEGI 16"
                value={ageRating}
                onChange={(event) => setAgeRating(event.target.value)}
                aria-invalid={Boolean(state.fieldErrors.age_rating)}
                aria-describedby={
                  state.fieldErrors.age_rating ? "game-age-error" : undefined
                }
                className={controlClassName}
              />
              {state.fieldErrors.age_rating && (
                <p id="game-age-error" className={errorClassName}>
                  {state.fieldErrors.age_rating}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="game-steam" className={labelClassName}>
                Steam AppID
              </label>
              <input
                id="game-steam"
                name="steam_appid"
                type="number"
                min={1}
                value={steamAppId}
                onChange={(event) => setSteamAppId(event.target.value)}
                aria-invalid={Boolean(state.fieldErrors.steam_appid)}
                aria-describedby={
                  state.fieldErrors.steam_appid
                    ? "game-steam-error"
                    : "game-steam-hint"
                }
                className={controlClassName}
              />
              {state.fieldErrors.steam_appid ? (
                <p id="game-steam-error" className={errorClassName}>
                  {state.fieldErrors.steam_appid}
                </p>
              ) : (
                <p id="game-steam-hint" className={hintClassName}>
                  Оставьте пустым, если игры нет в Steam.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Side fields */}
        <div className="space-y-5">
          <div>
            <span className={labelClassName}>Slug</span>
            {game ? (
              <code className="block rounded bg-gray-100 px-2 py-1.5 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                {game.slug}
              </code>
            ) : (
              <p className={hintClassName}>Создастся автоматически.</p>
            )}
            <p className={hintClassName}>
              {game
                ? "Генерируется бэкендом и не меняется при редактировании."
                : "Бэкенд построит slug из названия после сохранения."}
            </p>
          </div>

          <div>
            <span className={labelClassName}>Обложка</span>
            <div className="mb-2 flex items-start gap-3">
              {cover ? (
                <Image
                  src={cover}
                  alt={`Обложка игры ${title || "без названия"}`}
                  width={80}
                  height={120}
                  className="h-[120px] w-20 rounded object-cover"
                />
              ) : (
                <div className="flex h-[120px] w-20 items-center justify-center rounded bg-gray-200 p-1 text-center text-xs text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                  Нет обложки
                </div>
              )}
              <div className="min-w-0 flex-1">
                <input
                  id="game-cover"
                  name="cover"
                  type="file"
                  accept="image/*"
                  aria-invalid={Boolean(state.fieldErrors.cover)}
                  aria-describedby={
                    state.fieldErrors.cover ? "game-cover-error" : undefined
                  }
                  className="block w-full text-xs text-gray-600 file:mr-2 file:rounded file:border-0 file:bg-gray-100 file:px-2 file:py-1 file:text-xs file:font-medium file:text-gray-700 hover:file:bg-gray-200 dark:text-gray-300 dark:file:bg-gray-800 dark:file:text-gray-200"
                />
                <p className={hintClassName}>
                  {game
                    ? "Новый файл заменит текущую обложку."
                    : "Можно выбрать файл изображения."}
                </p>
                {state.fieldErrors.cover && (
                  <p id="game-cover-error" className={errorClassName}>
                    {state.fieldErrors.cover}
                  </p>
                )}
              </div>
            </div>
          </div>

          <fieldset>
            <legend className={labelClassName}>Жанры</legend>
            <div className="max-h-52 space-y-1 overflow-y-auto rounded border border-gray-200 p-2 dark:border-gray-700">
              {genres.length === 0 && (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Жанров пока нет.
                </p>
              )}
              {genres.map((genre) => (
                <label
                  key={genre.id}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    name="genres"
                    value={genre.id}
                    checked={selectedGenres.includes(genre.id)}
                    onChange={() =>
                      setSelectedGenres((current) =>
                        toggleId(current, genre.id),
                      )
                    }
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  {genre.name}
                </label>
              ))}
            </div>
            {state.fieldErrors.genres && (
              <p className={errorClassName}>{state.fieldErrors.genres}</p>
            )}
          </fieldset>

          <fieldset>
            <legend className={labelClassName}>Связанные игры</legend>
            <div className="max-h-52 space-y-1 overflow-y-auto rounded border border-gray-200 p-2 dark:border-gray-700">
              {relatedGames.length === 0 && (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Других игр в каталоге нет.
                </p>
              )}
              {relatedGames.map((related) => (
                <label
                  key={related.id}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    name="related_games"
                    value={related.id}
                    checked={selectedRelated.includes(related.id)}
                    onChange={() =>
                      setSelectedRelated((current) =>
                        toggleId(current, related.id),
                      )
                    }
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  <span className="truncate">
                    {related.title}{" "}
                    <span className="text-gray-400">
                      ({related.release_year})
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {state.fieldErrors.related_games && (
              <p className={errorClassName}>
                {state.fieldErrors.related_games}
              </p>
            )}
          </fieldset>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 pt-4 dark:border-gray-800">
        <button
          type="submit"
          disabled={isPending}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending
            ? isEdit
              ? "Сохраняем…"
              : "Создаём…"
            : isEdit
              ? "Сохранить"
              : "Создать"}
        </button>
        <Link
          href="/moderator/games"
          className="rounded border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          Отмена
        </Link>
        {game && (
          <Link
            href={`/games/${game.slug}`}
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            Открыть страницу игры
          </Link>
        )}
      </div>
    </form>
  );
}
