/**
 * Form state, parsing and Russian error messages for the game card form.
 *
 * The backend validates everything again; this module only gives the moderator
 * fast feedback and keeps the UI language consistent.
 */

import {
  GameApiError,
  type GameFieldErrors,
  type GameInput,
} from "./games-api";
import { SessionExpiredError } from "./server-access";

/** Result of a game Server Action, consumed by `useActionState`. */
export type GameFormState = {
  status: "idle" | "error";
  formError?: string;
  fieldErrors: Record<string, string>;
};

export const EMPTY_GAME_FORM_STATE: GameFormState = {
  status: "idle",
  fieldErrors: {},
};

export type ParsedGameForm = {
  input: GameInput;
  /** New cover; `null` keeps the current one (or means "no cover"). */
  cover: File | null;
  /** Only present in the edit form. */
  slug: string | null;
};

export type ParseGameFormResult =
  | { ok: true; value: ParsedGameForm }
  | { ok: false; state: GameFormState };

const NETWORK_ERROR =
  "Не удалось подключиться к серверу. Проверьте, что бэкенд запущен, и повторите попытку.";

const UNKNOWN_ERROR = "Не удалось выполнить запрос. Попробуйте ещё раз.";

function parseId(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string") {
    return null;
  }

  const id = Number.parseInt(value, 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/** Optional relation: an empty value means "not set". */
function parseOptionalId(
  value: FormDataEntryValue | null,
  name: string,
  fieldErrors: Record<string, string>,
): number | null {
  if (value === null || (typeof value === "string" && value.trim() === "")) {
    return null;
  }

  const id = parseId(value);

  if (id === null) {
    fieldErrors[name] = "Некорректное значение.";
  }

  return id;
}

function parseIds(
  formData: FormData,
  name: string,
  fieldErrors: Record<string, string>,
): number[] {
  const ids = new Set<number>();

  for (const value of formData.getAll(name)) {
    const id = parseId(value);

    if (id === null) {
      fieldErrors[name] = "Некорректное значение.";
    } else {
      ids.add(id);
    }
  }

  return [...ids];
}

/** Validates the submitted form and builds the API payload. */
export function parseGameForm(formData: FormData): ParseGameFormResult {
  const fieldErrors: Record<string, string> = {};

  const title = String(formData.get("title") ?? "").trim();

  if (!title) {
    fieldErrors.title = "Введите название.";
  } else if (title.length > 255) {
    fieldErrors.title = "Название не длиннее 255 символов.";
  }

  const rawYear = String(formData.get("release_year") ?? "").trim();
  let releaseYear = 0;

  if (!/^\d+$/.test(rawYear)) {
    fieldErrors.release_year = "Укажите год выпуска числом.";
  } else {
    releaseYear = Number.parseInt(rawYear, 10);

    if (releaseYear < 1950) {
      fieldErrors.release_year = "Год выпуска не может быть раньше 1950.";
    } else if (releaseYear > 65535) {
      fieldErrors.release_year = "Год выпуска слишком большой.";
    }
  }

  const developer = parseId(formData.get("developer"));

  if (developer === null) {
    fieldErrors.developer = "Выберите студию.";
  }

  const publisher = parseOptionalId(
    formData.get("publisher"),
    "publisher",
    fieldErrors,
  );

  const genres = parseIds(formData, "genres", fieldErrors);
  const relatedGames = parseIds(formData, "related_games", fieldErrors);

  const description = String(formData.get("description") ?? "");
  const ageRating = String(formData.get("age_rating") ?? "").trim();

  if (ageRating.length > 32) {
    fieldErrors.age_rating = "Возрастной рейтинг не длиннее 32 символов.";
  }

  const rawSteamAppId = String(formData.get("steam_appid") ?? "").trim();
  let steamAppId: number | null = null;

  if (rawSteamAppId) {
    if (!/^\d+$/.test(rawSteamAppId)) {
      fieldErrors.steam_appid = "Steam AppID — целое положительное число.";
    } else {
      steamAppId = Number.parseInt(rawSteamAppId, 10);

      if (steamAppId <= 0 || steamAppId > 2_147_483_647) {
        fieldErrors.steam_appid = "Steam AppID — целое положительное число.";
      }
    }
  }

  let cover: File | null = null;
  const rawCover = formData.get("cover");

  if (rawCover instanceof File && rawCover.size > 0) {
    if (!rawCover.type.startsWith("image/")) {
      fieldErrors.cover = "Выберите файл изображения.";
    } else {
      cover = rawCover;
    }
  }

  const rawSlug = formData.get("slug");
  const slug =
    typeof rawSlug === "string" && rawSlug.trim() ? rawSlug.trim() : null;

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, state: { status: "error", fieldErrors } };
  }

  return {
    ok: true,
    value: {
      input: {
        title,
        release_year: releaseYear,
        developer: developer as number,
        publisher,
        genres,
        description,
        age_rating: ageRating,
        steam_appid: steamAppId,
        related_games: relatedGames,
      },
      cover,
      slug,
    },
  };
}

const FIELD_LABELS: Record<string, string> = {
  title: "Название",
  release_year: "Год выпуска",
  developer: "Студия",
  publisher: "Издатель",
  genres: "Жанры",
  description: "Описание",
  age_rating: "Возрастной рейтинг",
  cover: "Обложка",
  steam_appid: "Steam AppID",
  related_games: "Связанные игры",
};

/**
 * Django answers in English, so known messages are translated and unknown
 * ones get a neutral fallback with the field name.
 */
function translateMessage(field: string, message: string): string {
  const text = message.toLowerCase();
  const label = FIELD_LABELS[field] ?? "Значение";

  if (/this field is required|this field may not be blank/.test(text)) {
    return "Обязательное поле.";
  }

  if (/must be unique|already exists/.test(text)) {
    return field === "steam_appid"
      ? "Игра с таким Steam AppID уже существует."
      : "Такое значение уже занято.";
  }

  if (/cannot be related to itself/.test(text)) {
    return "Игру нельзя связать с самой собой.";
  }

  if (/object does not exist|invalid pk/.test(text)) {
    return "Выбранное значение не найдено.";
  }

  if (/not a valid integer/.test(text)) {
    return "Введите целое число.";
  }

  if (/greater than or equal to 1950/.test(text)) {
    return "Год выпуска не может быть раньше 1950.";
  }

  if (/no more than \d+ characters/.test(text)) {
    return "Слишком длинное значение.";
  }

  return `${label}: некорректное значение.`;
}

function firstTranslated(
  field: string,
  messages: string[],
): string | undefined {
  return messages.length > 0
    ? translateMessage(field, messages[0])
    : undefined;
}

function mapFieldErrors(errors: GameFieldErrors): Record<string, string> {
  const fieldErrors: Record<string, string> = {};

  for (const [field, messages] of Object.entries(errors)) {
    const message = firstTranslated(field, messages);

    if (message) {
      fieldErrors[field] = message;
    }
  }

  return fieldErrors;
}

/** Converts an API failure into Russian text for the form. */
export function describeGameError(error: unknown): GameFormState {
  if (error instanceof SessionExpiredError) {
    return {
      status: "error",
      formError: error.message,
      fieldErrors: {},
    };
  }

  if (!(error instanceof GameApiError)) {
    return { status: "error", formError: UNKNOWN_ERROR, fieldErrors: {} };
  }

  if (error.status === 0) {
    return { status: "error", formError: NETWORK_ERROR, fieldErrors: {} };
  }

  if (error.status === 401) {
    return {
      status: "error",
      formError: "Сессия истекла. Войдите снова.",
      fieldErrors: {},
    };
  }

  if (error.status === 403) {
    return {
      status: "error",
      formError:
        "Недостаточно прав. Проверьте, что пользователь входит в группу «Модераторы».",
      fieldErrors: {},
    };
  }

  if (error.status === 404) {
    return {
      status: "error",
      formError: "Игра не найдена. Возможно, её уже удалили.",
      fieldErrors: {},
    };
  }

  const fieldErrors = mapFieldErrors(error.fieldErrors);
  const formLevelMessages =
    error.fieldErrors.non_field_errors ?? error.fieldErrors.__all__;

  delete fieldErrors.non_field_errors;
  delete fieldErrors.__all__;

  const formLevelError = formLevelMessages?.length
    ? translateMessage("__all__", formLevelMessages[0])
    : undefined;

  if (formLevelError) {
    return { status: "error", formError: formLevelError, fieldErrors };
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", fieldErrors };
  }

  return {
    status: "error",
    formError: "Не удалось сохранить карточку. Проверьте поля и повторите попытку.",
    fieldErrors: {},
  };
}
