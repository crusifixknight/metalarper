"use client";

import { useActionState } from "react";

import { deleteGameAction } from "@/app/actions/games";
import type { GameFormState } from "@/lib/game-form";

const EMPTY_DELETE_STATE: GameFormState = {
  status: "idle",
  fieldErrors: {},
};

type DeleteGameButtonProps = {
  slug: string;
  title: string;
};

/**
 * Deletion is irreversible, so the browser asks for confirmation first.
 * The server action re-checks the role and the API permission separately.
 */
export default function DeleteGameButton({
  slug,
  title,
}: DeleteGameButtonProps) {
  const [state, formAction, isPending] = useActionState(
    deleteGameAction,
    EMPTY_DELETE_STATE,
  );

  return (
    <form
      action={formAction}
      className="inline-flex flex-col gap-1"
      onSubmit={(event) => {
        const confirmed = window.confirm(
          `Удалить карточку «${title}»? Это действие нельзя отменить.`,
        );

        if (!confirmed) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="slug" value={slug} />
      <button
        type="submit"
        disabled={isPending}
        className="text-left text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-60 dark:text-red-400"
      >
        {isPending ? "Удаляем…" : "Удалить"}
      </button>
      {state.formError && (
        <span role="alert" className="text-xs text-red-600 dark:text-red-400">
          {state.formError}
        </span>
      )}
    </form>
  );
}
