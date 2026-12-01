"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  describeGameError,
  parseGameForm,
  type GameFormState,
} from "@/lib/game-form";
import { updateGame, updateGameCover } from "@/lib/games-api";
import { isModerator } from "@/lib/roles";
import { withAccessToken } from "@/lib/server-access";
import { getCurrentUser } from "@/lib/session";

const FORBIDDEN: GameFormState = {
  status: "error",
  formError:
    "Недостаточно прав. Проверьте, что пользователь входит в группу «Модераторы».",
  fieldErrors: {},
};

/**
 * Server Actions are reachable with direct POST requests, so every action
 * repeats the moderator guard instead of relying on the page layout.
 */
async function denyNonModerator(): Promise<GameFormState | null> {
  const user = await getCurrentUser();
  return isModerator(user) ? null : FORBIDDEN;
}

/**
 * Saves the text fields and then the cover in a separate multipart request.
 * If the cover fails, the text changes are already saved and the form reports
 * that explicitly instead of pretending nothing happened.
 */
export async function updateGameAction(
  _previousState: GameFormState,
  formData: FormData,
): Promise<GameFormState> {
  const denied = await denyNonModerator();

  if (denied) {
    return denied;
  }

  const parsed = parseGameForm(formData);

  if (!parsed.ok) {
    return parsed.state;
  }

  const { input, cover, slug } = parsed.value;

  if (!slug) {
    return {
      status: "error",
      formError: "Не указан slug игры.",
      fieldErrors: {},
    };
  }

  try {
    await withAccessToken((access) => updateGame(slug, input, access));
  } catch (error) {
    return describeGameError(error);
  }

  let coverError: GameFormState | null = null;

  if (cover) {
    try {
      await withAccessToken((access) => updateGameCover(slug, cover, access));
    } catch (error) {
      coverError = describeGameError(error);
    }
  }

  revalidatePath("/");
  revalidatePath("/moderator/games");
  revalidatePath(`/moderator/games/${slug}/edit`);
  revalidatePath(`/games/${slug}`);

  if (coverError) {
    return {
      status: "error",
      formError: `Основные поля сохранены, но обложку загрузить не удалось. ${
        coverError.formError ?? ""
      }`.trim(),
      fieldErrors: coverError.fieldErrors,
    };
  }

  redirect("/moderator/games?notice=updated");
}
