"use client";

import { useActionState, useEffect, useMemo, useState } from "react";

import {
  createReplyAction,
  updateReplyAction,
} from "@/app/actions/reviews";
import type { ReviewReply } from "@/lib/api";
import {
  EMPTY_REPLY_FORM_STATE,
  MAX_REPLY_LENGTH,
} from "@/lib/review-form";

const controlClassName =
  "w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900";

type ReplyFormProps = {
  reviewId: number;
  slug: string;
  /** When set, the form edits this reply instead of creating a new one. */
  reply?: ReviewReply;
  onDone: () => void;
  onCancel: () => void;
};

export default function ReplyForm({
  reviewId,
  slug,
  reply,
  onDone,
  onCancel,
}: ReplyFormProps) {
  const action = useMemo(
    () =>
      reply
        ? updateReplyAction.bind(null, reply.id, slug)
        : createReplyAction.bind(null, reviewId, slug),
    [reply, reviewId, slug],
  );
  const [state, formAction, isPending] = useActionState(
    action,
    EMPTY_REPLY_FORM_STATE,
  );
  const [text, setText] = useState(reply?.text ?? "");

  useEffect(() => {
    if (state.status === "success") {
      onDone();
    }
  }, [state.status, onDone]);

  const textId = `reply-text-${reviewId}-${reply?.id ?? "new"}`;

  return (
    <form action={formAction} className="space-y-2">
      {state.fieldErrors.form && (
        <p
          role="alert"
          className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
        >
          {state.fieldErrors.form}
        </p>
      )}

      <div>
        <label
          htmlFor={textId}
          className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-200"
        >
          Ответ
        </label>
        <textarea
          id={textId}
          name="text"
          rows={2}
          maxLength={MAX_REPLY_LENGTH}
          required
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={Boolean(state.fieldErrors.text)}
          aria-describedby={
            state.fieldErrors.text ? `${textId}-error` : undefined
          }
          className={controlClassName}
        />
        {state.fieldErrors.text && (
          <p
            id={`${textId}-error`}
            className="mt-1 text-xs text-red-600 dark:text-red-400"
          >
            {state.fieldErrors.text}
          </p>
        )}
        <p className="mt-1 text-right text-xs text-gray-400 dark:text-gray-500">
          {text.length} / {MAX_REPLY_LENGTH}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Сохраняем…" : reply ? "Сохранить" : "Ответить"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          Отмена
        </button>
      </div>
    </form>
  );
}
