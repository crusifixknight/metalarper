"use client";

import { useActionState, useState, useTransition } from "react";

import {
  resetAvatarAction,
  uploadAvatarAction,
} from "@/app/actions/profile";
import {
  AVATAR_ACCEPT,
  AVATAR_MAX_LABEL,
  type AvatarFormState,
} from "@/lib/profile-form";

const INITIAL_STATE: AvatarFormState = { status: "idle" };

type AvatarFormProps = {
  /** Absolute media URL or `null` when the placeholder is shown. */
  avatarUrl: string | null;
  /** Used in the alt text and the hint. */
  username: string;
};

/**
 * Owner-only avatar upload and reset. The file is validated on the client and
 * again in the Server Action; the page revalidates after a successful write,
 * so the header avatar updates without a reload.
 */
export default function AvatarForm({ avatarUrl, username }: AvatarFormProps) {
  const [state, formAction, isUploading] = useActionState(
    uploadAvatarAction,
    INITIAL_STATE,
  );
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResetting, startReset] = useTransition();

  function handleReset() {
    setResetError(null);
    startReset(async () => {
      const result = await resetAvatarAction();

      if (result.status === "error") {
        setResetError(result.error ?? "Не удалось удалить аватар.");
      }
    });
  }

  return (
    <section className="mt-6 rounded border border-gray-200 p-4 dark:border-gray-800">
      <h2 className="mb-1 text-sm font-semibold">Аватар</h2>
      <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
        JPEG, PNG или WebP, не больше {AVATAR_MAX_LABEL}. Сейчас{" "}
        {avatarUrl ? "загружен ваш аватар." : "показывается заглушка."}
      </p>

      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <label className="sr-only" htmlFor="profile-avatar">
          Файл аватара для {username}
        </label>
        <input
          id="profile-avatar"
          type="file"
          name="avatar"
          accept={AVATAR_ACCEPT}
          required
          className="min-w-0 flex-1 text-sm text-gray-700 file:mr-3 file:rounded file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 dark:text-gray-200 dark:file:bg-gray-800 dark:file:text-gray-200"
        />
        <button
          type="submit"
          disabled={isUploading}
          className="rounded border border-blue-300 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-blue-950"
        >
          {isUploading ? "Загружаем…" : avatarUrl ? "Заменить" : "Загрузить"}
        </button>

        {avatarUrl && (
          <button
            type="button"
            onClick={handleReset}
            disabled={isResetting}
            className="rounded border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-700 dark:text-red-300 dark:hover:bg-red-950"
          >
            {isResetting ? "Удаляем…" : "Удалить"}
          </button>
        )}
      </form>

      {state.status === "error" && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      {state.status === "success" && !resetError && (
        <p className="mt-2 text-xs text-green-700 dark:text-green-400">
          Аватар сохранён.
        </p>
      )}
      {resetError && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {resetError}
        </p>
      )}
    </section>
  );
}
