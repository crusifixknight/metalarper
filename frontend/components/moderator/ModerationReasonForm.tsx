"use client";

import { useId, useState, useTransition } from "react";
import type { FormEvent } from "react";

import {
  MODERATION_REASON_MAX,
  MODERATION_REASON_MIN,
  type ModerationActionResult,
} from "@/lib/moderation-form";

type ModerationReasonFormProps = {
  /** Short heading shown above the textarea. */
  title: string;
  /** Label of the confirm button, for example «Удалить рецензию». */
  submitLabel: string;
  /** Optional extra explanation below the heading. */
  description?: string;
  onCancel: () => void;
  onSubmit: (reason: string) => Promise<ModerationActionResult>;
};

/**
 * Reason prompt shared by moderator actions. The reason is mandatory; the
 * actual request runs in a Server Action passed through `onSubmit`.
 */
export default function ModerationReasonForm({
  title,
  submitLabel,
  description,
  onCancel,
  onSubmit,
}: ModerationReasonFormProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputId = useId();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const value = reason.trim();

    if (value.length < MODERATION_REASON_MIN) {
      setError(`Укажите причину: минимум ${MODERATION_REASON_MIN} символа.`);
      return;
    }

    if (value.length > MODERATION_REASON_MAX) {
      setError(`Причина не должна превышать ${MODERATION_REASON_MAX} символов.`);
      return;
    }

    startTransition(async () => {
      const result = await onSubmit(value);

      if (!result.ok) {
        setError(result.error ?? "Не удалось выполнить действие.");
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 space-y-2 rounded border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950"
    >
      <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
        {title}
      </h3>

      {description && (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          {description}
        </p>
      )}

      <label
        htmlFor={inputId}
        className="block text-xs font-medium text-gray-700 dark:text-gray-200"
      >
        Причина (обязательно)
      </label>
      <textarea
        id={inputId}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        rows={3}
        maxLength={MODERATION_REASON_MAX}
        placeholder="Коротко объясните, что нарушает правила."
        className="w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900"
      />

      {error && (
        <p
          role="alert"
          className="text-xs text-red-600 dark:text-red-400"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Отправляем…" : submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={isPending}
          className="rounded border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          Отмена
        </button>
      </div>
    </form>
  );
}
