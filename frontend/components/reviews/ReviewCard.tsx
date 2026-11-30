"use client";

import { useState, useTransition } from "react";

import { deleteReviewAction } from "@/app/actions/reviews";
import ReviewForm from "@/components/reviews/ReviewForm";
import StarRating from "@/components/StarRating";
import type { Review } from "@/lib/api";

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

type ReviewCardProps = {
  review: Review;
  slug: string;
  isOwn: boolean;
};

/** One review: author, date, stars and text. Own reviews can be edited or deleted. */
export default function ReviewCard({ review, slug, isOwn }: ReviewCardProps) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    if (!window.confirm("Удалить рецензию?")) {
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await deleteReviewAction(review.id, slug);

      if (!result.ok) {
        setError(result.error ?? "Не удалось удалить рецензию.");
      }
    });
  }

  return (
    <div className="rounded border border-gray-200 p-3 dark:border-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="font-semibold text-gray-900 dark:text-gray-100">
            {review.author.username}
          </span>
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {formatDate(review.created_at)}
          </span>
        </div>
        <StarRating rating={review.rating} />
      </div>

      {editing ? (
        <div className="mt-3">
          <ReviewForm
            slug={slug}
            review={review}
            onDone={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-gray-700 dark:text-gray-300">
            {review.text}
          </p>
          {isOwn && (
            <div className="mt-2 flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Изменить
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isPending}
                className="font-medium text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-60 dark:text-red-400"
              >
                {isPending ? "Удаляем…" : "Удалить"}
              </button>
            </div>
          )}
        </>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
