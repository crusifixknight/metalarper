"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { deleteReviewAction, removeStampAction } from "@/app/actions/reviews";
import ReplyForm from "@/components/reviews/ReplyForm";
import ReplyItem from "@/components/reviews/ReplyItem";
import ReviewForm from "@/components/reviews/ReviewForm";
import StampPalette from "@/components/reviews/StampPalette";
import RoleBadge from "@/components/RoleBadge";
import StarRating from "@/components/StarRating";
import UserAvatar from "@/components/UserAvatar";
import type { Review, ReviewStamp, Stamp } from "@/lib/api";
import { formatReviewDate } from "@/lib/review-format";

type ReviewCardProps = {
  review: Review;
  slug: string;
  /** `null` for guests; used to detect the author of the review and replies. */
  currentUserId: number | null;
  /** Public stamp catalog shared by all cards. */
  stamps: Stamp[];
};

/**
 * One review: author, date, stars, text, stamps and replies. Own reviews can be
 * edited or deleted. Any signed-in user can reply or stamp; guests get hints.
 */
export default function ReviewCard({
  review,
  slug,
  currentUserId,
  stamps,
}: ReviewCardProps) {
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isStampPending, startStampTransition] = useTransition();
  const isOwn = review.author.id === currentUserId;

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

  function handleRemoveStamp(stamp: ReviewStamp) {
    setError(null);
    startStampTransition(async () => {
      const result = await removeStampAction(review.id, stamp.id, slug);

      if (!result.ok) {
        setError(result.error ?? "Не удалось убрать штамп.");
      }
    });
  }

  function handleReply() {
    setHint(null);

    if (currentUserId === null) {
      setHint("Войдите, чтобы ответить — кнопка «Войти» в шапке.");
      return;
    }

    setReplying((value) => !value);
  }

  return (
    <div className="rounded border border-gray-200 p-3 dark:border-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <UserAvatar
            username={review.author.username}
            avatar={review.author.avatar}
            size={28}
          />
          <Link
            href={`/users/${encodeURIComponent(review.author.username)}`}
            className="font-semibold text-gray-900 hover:underline dark:text-gray-100"
          >
            {review.author.username}
          </Link>
          {review.author.is_moderator && <RoleBadge />}
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {formatReviewDate(review.created_at)}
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

          {review.stamps.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {review.stamps.map((stamp) => (
                <li key={stamp.id}>
                  <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
                    <span aria-hidden="true">{stamp.emoji}</span>
                    <span>{stamp.text}</span>
                    <span className="text-gray-400 dark:text-gray-500">
                      {stamp.count}
                    </span>
                    {stamp.by_me && (
                      <button
                        type="button"
                        onClick={() => handleRemoveStamp(stamp)}
                        disabled={isStampPending}
                        aria-label={`Убрать штамп «${stamp.text}»`}
                        className="ml-0.5 rounded-full px-1 text-gray-400 hover:bg-gray-200 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-gray-700 dark:hover:text-gray-200"
                      >
                        ×
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {review.replies.length > 0 && (
            <ul className="mt-3 space-y-2">
              {review.replies.map((reply) => (
                <ReplyItem
                  key={reply.id}
                  reply={reply}
                  reviewId={review.id}
                  slug={slug}
                  isOwn={reply.author.id === currentUserId}
                />
              ))}
            </ul>
          )}

          {replying && (
            <div className="mt-3">
              <ReplyForm
                reviewId={review.id}
                slug={slug}
                onDone={() => setReplying(false)}
                onCancel={() => setReplying(false)}
              />
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={handleReply}
              className="font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Ответить
            </button>
            {!isOwn && (
              <StampPalette
                reviewId={review.id}
                slug={slug}
                stamps={stamps}
                isGuest={currentUserId === null}
              />
            )}
            {isOwn && (
              <>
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
              </>
            )}
          </div>

          {hint && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {hint}
            </p>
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
