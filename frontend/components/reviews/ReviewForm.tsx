"use client";

import { useActionState, useEffect, useMemo, useState } from "react";

import {
  createReviewAction,
  updateReviewAction,
} from "@/app/actions/reviews";
import StarInput from "@/components/reviews/StarInput";
import type { Review } from "@/lib/api";
import { EMPTY_REVIEW_FORM_STATE } from "@/lib/review-form";

const controlClassName =
  "w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900";

type ReviewFormProps = {
  slug: string;
  /** When set, the form edits this review instead of creating a new one. */
  review?: Review;
  onDone?: () => void;
  onCancel?: () => void;
};

export default function ReviewForm({
  slug,
  review,
  onDone,
  onCancel,
}: ReviewFormProps) {
  const action = useMemo(
    () =>
      review
        ? updateReviewAction.bind(null, review.id, slug)
        : createReviewAction.bind(null, slug),
    [review, slug],
  );
  const [state, formAction, isPending] = useActionState(
    action,
    EMPTY_REVIEW_FORM_STATE,
  );
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [text, setText] = useState(review?.text ?? "");

  useEffect(() => {
    if (state.status === "success") {
      onDone?.();
    }
  }, [state.status, onDone]);

  const textId = `review-text-${review?.id ?? "new"}`;

  return (
    <form action={formAction} className="space-y-3">
      {state.fieldErrors.form && (
        <p
          role="alert"
          className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
        >
          {state.fieldErrors.form}
        </p>
      )}

      <StarInput
        value={rating}
        onChange={setRating}
        error={state.fieldErrors.rating}
      />

      <div>
        <label
          htmlFor={textId}
          className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-200"
        >
          Текст рецензии
        </label>
        <textarea
          id={textId}
          name="text"
          rows={4}
          maxLength={5000}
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
          {text.length} / 5000
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending
            ? "Сохраняем…"
            : review
              ? "Сохранить"
              : "Оставить рецензию"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Отмена
          </button>
        )}
      </div>
    </form>
  );
}
