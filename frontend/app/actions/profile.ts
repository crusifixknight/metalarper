"use server";

import { revalidatePath } from "next/cache";

import {
  ApiError,
  getGames,
  type CatalogFilters,
  type GameBrief,
  type ProfileGameKind,
} from "@/lib/api";
import type { ProfileActionResult } from "@/lib/profile-form";
import {
  ProfileApiError,
  addProfileGame,
  removeProfileGame,
} from "@/lib/profiles-api";
import { SessionExpiredError, withAccessToken } from "@/lib/server-access";
import { getCurrentUser } from "@/lib/session";

/** How many catalog matches the profile picker shows at once. */
const PICKER_LIMIT = 8;

const EMPTY_FILTERS: CatalogFilters = {
  genres: [],
  developer: null,
  yearFrom: null,
  yearTo: null,
  search: "",
  sort: "title",
};

function toBrief(game: {
  id: number;
  title: string;
  slug: string;
  release_year: number;
  cover: string | null;
}): GameBrief {
  return {
    id: game.id,
    title: game.title,
    slug: game.slug,
    release_year: game.release_year,
    cover: game.cover,
  };
}

/**
 * Catalog search for the owner's picker. Public data, so no token is needed;
 * the action is only rendered for the profile owner anyway.
 */
export async function searchProfileGamesAction(
  query: string,
): Promise<GameBrief[]> {
  const search = query.trim();

  if (!search) {
    return [];
  }

  try {
    const page = await getGames({ ...EMPTY_FILTERS, search });
    return page.results.slice(0, PICKER_LIMIT).map(toBrief);
  } catch {
    return [];
  }
}

function describeFailure(error: unknown): string {
  if (error instanceof SessionExpiredError) {
    return error.message;
  }

  if (error instanceof ProfileApiError) {
    if (error.status === 401) {
      return "Сессия истекла. Войдите снова.";
    }

    if (error.status === 0) {
      return error.message;
    }

    if (error.status === 400 && /already in this list/i.test(error.message)) {
      return "Эта игра уже есть в списке.";
    }

    return error.message;
  }

  if (error instanceof ApiError) {
    return error.message;
  }

  return "Не удалось обновить список. Попробуйте позже.";
}

/** Revalidates the current user's profile page after a list change. */
async function revalidateOwnProfile(): Promise<void> {
  const user = await getCurrentUser();

  if (user) {
    revalidatePath(`/users/${user.username}`);
  }
}

/** Adds a game to the current user's favorite or recent list. */
export async function addProfileGameAction(
  gameId: number,
  kind: ProfileGameKind,
): Promise<ProfileActionResult> {
  const user = await getCurrentUser();

  if (!user) {
    return { ok: false, error: "Войдите, чтобы менять списки игр." };
  }

  try {
    await withAccessToken((access) => addProfileGame(gameId, kind, access));
  } catch (error) {
    return { ok: false, error: describeFailure(error) };
  }

  await revalidateOwnProfile();
  return { ok: true };
}

/** Removes a game from one of the current user's lists. */
export async function removeProfileGameAction(
  slug: string,
  kind: ProfileGameKind,
): Promise<ProfileActionResult> {
  const user = await getCurrentUser();

  if (!user) {
    return { ok: false, error: "Войдите, чтобы менять списки игр." };
  }

  try {
    await withAccessToken((access) => removeProfileGame(slug, kind, access));
  } catch (error) {
    return { ok: false, error: describeFailure(error) };
  }

  await revalidateOwnProfile();
  return { ok: true };
}
