"use client";

import { useState, useTransition } from "react";

import { removeProfileGameAction } from "@/app/actions/profile";
import type { ProfileGameKind } from "@/lib/api";

type RemoveGameButtonProps = {
  slug: string;
  kind: ProfileGameKind;
};

/** Removes one game from the current user's list; only the owner sees it. */
export default function RemoveGameButton({
  slug,
  kind,
}: RemoveGameButtonProps) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleRemove() {
    setError(null);
    startTransition(async () => {
      const result = await removeProfileGameAction(slug, kind);

      if (!result.ok) {
        setError(result.error ?? "Не удалось убрать игру из списка.");
      }
    });
  }

  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={handleRemove}
        disabled={isPending}
        className="text-xs font-medium text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-60 dark:text-red-400"
      >
        {isPending ? "Убираем…" : "Убрать"}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
