"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { addStampAction } from "@/app/actions/reviews";
import type { Stamp } from "@/lib/api";

type StampPaletteProps = {
  reviewId: number;
  slug: string;
  /** Public catalog; empty means stamping is unavailable. */
  stamps: Stamp[];
  isGuest: boolean;
};

/**
 * "Добавить штамп" button with a compact catalog. Choosing a stamp adds one
 * installation; the palette closes after a successful request.
 */
export default function StampPalette({
  reviewId,
  slug,
  stamps,
  isGuest,
}: StampPaletteProps) {
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (stamps.length === 0) {
    return null;
  }

  function handleToggle() {
    setError(null);
    setHint(null);

    if (isGuest) {
      setHint("Войдите, чтобы поставить штамп — кнопка «Войти» в шапке.");
      return;
    }

    setOpen((value) => !value);
  }

  function handlePick(stamp: Stamp) {
    setError(null);
    startTransition(async () => {
      const result = await addStampAction(reviewId, stamp.id, slug);

      if (!result.ok) {
        setError(result.error ?? "Не удалось добавить штамп.");
        return;
      }

      setOpen(false);
    });
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="menu"
        className="font-medium text-blue-600 hover:underline dark:text-blue-400"
      >
        Добавить штамп
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Выбор штампа"
          className="absolute left-0 top-full z-20 mt-1 max-h-60 w-60 overflow-y-auto rounded border border-gray-200 bg-white p-2 shadow-lg dark:border-gray-700 dark:bg-gray-900"
        >
          <ul className="grid grid-cols-2 gap-1">
            {stamps.map((stamp) => (
              <li key={stamp.id}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handlePick(stamp)}
                  disabled={isPending}
                  className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-xs text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  <span aria-hidden="true">{stamp.emoji}</span>
                  <span className="truncate">{stamp.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {hint && (
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{hint}</p>
      )}

      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
