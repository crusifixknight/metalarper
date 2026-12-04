"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { deleteReplyAction } from "@/app/actions/reviews";
import RoleBadge from "@/components/RoleBadge";
import ReplyForm from "@/components/reviews/ReplyForm";
import UserAvatar from "@/components/UserAvatar";
import type { ReviewReply } from "@/lib/api";
import { formatReviewDate } from "@/lib/review-format";

type ReplyItemProps = {
  reply: ReviewReply;
  reviewId: number;
  slug: string;
  isOwn: boolean;
  /** Blocked profiles cannot edit or delete their replies. */
  isBlocked: boolean;
};

/** One reply: author, date and text. The author can edit or delete it. */
export default function ReplyItem({
  reply,
  reviewId,
  slug,
  isOwn,
  isBlocked,
}: ReplyItemProps) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    if (!window.confirm("Удалить ответ?")) {
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await deleteReplyAction(reply.id, slug);

      if (!result.ok) {
        setError(result.error ?? "Не удалось удалить ответ.");
      }
    });
  }

  return (
    <li className="rounded border-l-2 border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-900">
      <div className="flex flex-wrap items-center gap-2">
        <UserAvatar
          username={reply.author.username}
          avatar={reply.author.avatar}
          size={24}
        />
        <Link
          href={`/users/${encodeURIComponent(reply.author.username)}`}
          className="text-xs font-semibold text-gray-900 hover:underline dark:text-gray-100"
        >
          {reply.author.username}
        </Link>
        {reply.author.is_moderator && <RoleBadge />}
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {formatReviewDate(reply.created_at)}
        </span>
      </div>

      {editing ? (
        <div className="mt-2">
          <ReplyForm
            reviewId={reviewId}
            slug={slug}
            reply={reply}
            onDone={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-gray-700 dark:text-gray-300">
            {reply.text}
          </p>
          {isOwn && !isBlocked && (
            <div className="mt-1 flex items-center gap-3 text-xs">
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
        <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </li>
  );
}
