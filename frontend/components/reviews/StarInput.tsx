"use client";

const STARS = [1, 2, 3, 4, 5];

type StarInputProps = {
  value: number;
  onChange: (value: number) => void;
  error?: string;
};

/** Mandatory 1-5 star picker used by the review form. */
export default function StarInput({ value, onChange, error }: StarInputProps) {
  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      onChange(Math.min(5, value + 1));
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      onChange(Math.max(1, value - 1));
    }
  }

  return (
    <div>
      <span
        id="review-rating-label"
        className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-200"
      >
        Оценка
      </span>
      <div
        role="radiogroup"
        aria-labelledby="review-rating-label"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "review-rating-error" : undefined}
        onKeyDown={handleKeyDown}
        className="flex items-center gap-1"
      >
        {STARS.map((star) => (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} из 5`}
            onClick={() => onChange(star)}
            className={`text-2xl leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              star <= value
                ? "text-amber-400"
                : "text-gray-300 hover:text-amber-300 dark:text-gray-600"
            }`}
          >
            ★
          </button>
        ))}
        <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">
          {value > 0 ? `${value} из 5` : "не выбрана"}
        </span>
      </div>
      <input type="hidden" name="rating" value={value || ""} />
      {error && (
        <p id="review-rating-error" className="mt-1 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
