"use client";

import { useState, useTransition } from "react";

import {
  blockUserAction,
  unblockUserAction,
} from "@/app/actions/moderation";
import ModerationReasonForm from "@/components/moderator/ModerationReasonForm";

type ProfileBlockControlProps = {
  username: string;
  isBlocked: boolean;
  /** The reason is returned only to the owner and the moderators. */
  reason: string | null;
};

/**
 * Moderator-only block switch on a public profile. Blocking requires a reason;
 * unblocking is immediate. The backend repeats the role check.
 */
export default function ProfileBlockControl({
  username,
  isBlocked,
  reason,
}: ProfileBlockControlProps) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function handleBlock(value: string) {
    const result = await blockUserAction(username, value);

    if (result.ok) {
      setAsking(false);
    }

    return result;
  }

  function handleUnblock() {
    setError(null);
    startTransition(async () => {
      const result = await unblockUserAction(username);

      if (!result.ok) {
        setError(result.error ?? "Не удалось разблокировать пользователя.");
      }
    });
  }

  return (
    <div className="mt-4">
      {isBlocked ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleUnblock}
            disabled={isPending}
            className="rounded border border-green-600 px-3 py-1.5 text-sm font-medium text-green-700 hover:bg-green-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-green-500 dark:text-green-400 dark:hover:bg-green-950"
          >
            {isPending ? "Разблокируем…" : "Разблокировать"}
          </button>
          {reason && (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              Причина блокировки: {reason}
            </span>
          )}
        </div>
      ) : asking ? (
        <ModerationReasonForm
          title="Заблокировать пользователя"
          submitLabel="Заблокировать"
          description="Пользователь сохранит доступ к чтению сайта, но не сможет писать рецензии, ответы, штампы и менять профиль."
          onCancel={() => setAsking(false)}
          onSubmit={handleBlock}
        />
      ) : (
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="rounded border border-amber-600 px-3 py-1.5 text-sm font-medium text-amber-700 hover:bg-amber-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-amber-500 dark:text-amber-400 dark:hover:bg-amber-950"
        >
          Заблокировать пользователя
        </button>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
