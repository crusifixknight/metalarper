"use server";

import { revalidatePath } from "next/cache";

import {
  ApiError,
  getGames,
  type CatalogFilters,
  type GameBrief,
  type ProfileGameKind,
} from "@/lib/api";
import type { AvatarFormState, BioFormState, ProfileActionResult } from "@/lib/profile-form";
import { AVATAR_ACCEPT, AVATAR_MAX_BYTES, BIO_MAX_LENGTH } from "@/lib/profile-form";
import {
  ProfileApiError,
  addProfileGame,
  removeProfileGame,
  resetAvatar,
  updateProfile,
  uploadAvatar,
} from "@/lib/profiles-api";
import { SessionExpiredError, withAccessToken } from "@/lib/server-access";
import { getCurrentUser, setUserCookie } from "@/lib/session";

/** How many catalog matches the profile picker shows at once. */
const PICKER_LIMIT = 8;

const EMPTY_FILTERS: CatalogFilters = {
  genres: [],
  developer: null,
  publisher: null,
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

/** Saves the current user's public «о себе» text. */
export async function updateProfileAction(
  _previousState: BioFormState,
  formData: FormData,
): Promise<BioFormState> {
  const raw = formData.get("bio");
  const bio = typeof raw === "string" ? raw.trim() : "";

  if (bio.length > BIO_MAX_LENGTH) {
    return {
      status: "error",
      error: `Текст не должен превышать ${BIO_MAX_LENGTH} символов.`,
    };
  }

  const user = await getCurrentUser();

  if (!user) {
    return { status: "error", error: "Войдите, чтобы изменить профиль." };
  }

  try {
    await withAccessToken((access) => updateProfile(bio, access));
  } catch (error) {
    if (error instanceof SessionExpiredError) {
      return { status: "error", error: error.message };
    }

    if (error instanceof ProfileApiError) {
      if (error.status === 401) {
        return { status: "error", error: "Сессия истекла. Войдите снова." };
      }

      if (error.status === 0) {
        return { status: "error", error: error.message };
      }
    }

    return {
      status: "error",
      error: "Не удалось сохранить профиль. Попробуйте позже.",
    };
  }

  await revalidateOwnProfile();
  return { status: "success" };
}

const AVATAR_TYPES = new Set(AVATAR_ACCEPT.split(","));

/** Client-side checks repeated on the server before touching the API. */
function avatarTypeError(file: File): string | null {
  if (file.size === 0) {
    return "Выберите файл с изображением.";
  }

  if (file.size > AVATAR_MAX_BYTES) {
    return "Файл больше 5 МБ.";
  }

  if (!AVATAR_TYPES.has(file.type)) {
    return "Поддерживаются только JPEG, PNG и WebP.";
  }

  return null;
}

function describeAvatarFailure(error: unknown): string {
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

    return (
      "Не удалось сохранить аватар. Проверьте формат (JPEG, PNG, WebP) " +
      "и размер до 5 МБ."
    );
  }

  return "Не удалось сохранить аватар. Попробуйте позже.";
}

/** Uploads or replaces the current user's avatar. */
export async function uploadAvatarAction(
  _previousState: AvatarFormState,
  formData: FormData,
): Promise<AvatarFormState> {
  const value = formData.get("avatar");

  if (!(value instanceof File)) {
    return { status: "error", error: "Выберите файл с изображением." };
  }

  const typeError = avatarTypeError(value);

  if (typeError) {
    return { status: "error", error: typeError };
  }

  const user = await getCurrentUser();

  if (!user) {
    return { status: "error", error: "Войдите, чтобы изменить аватар." };
  }

  try {
    const profile = await withAccessToken((access) =>
      uploadAvatar(value, access),
    );
    await setUserCookie({ ...user, avatar: profile.avatar });
  } catch (error) {
    return { status: "error", error: describeAvatarFailure(error) };
  }

  revalidatePath("/", "layout");
  revalidatePath(`/users/${user.username}`);
  return { status: "success" };
}

/** Removes the current user's avatar and shows the placeholder again. */
export async function resetAvatarAction(): Promise<AvatarFormState> {
  const user = await getCurrentUser();

  if (!user) {
    return { status: "error", error: "Войдите, чтобы изменить аватар." };
  }

  try {
    const profile = await withAccessToken((access) => resetAvatar(access));
    await setUserCookie({ ...user, avatar: profile.avatar });
  } catch (error) {
    return { status: "error", error: describeAvatarFailure(error) };
  }

  revalidatePath("/", "layout");
  revalidatePath(`/users/${user.username}`);
  return { status: "success" };
}

