import { formatReviewCount } from "@/lib/review-form";

type ReviewSummaryProps = {
  average: number | null;
  total: number;
  distribution: { stars: number; count: number }[];
};

/** Average score and the number of reviews for each star value. */
export default function ReviewSummary({
  average,
  total,
  distribution,
}: ReviewSummaryProps) {
  return (
    <div className="rounded border border-gray-200 p-4 dark:border-gray-800">
      <h3 className="mb-3 text-sm font-semibold">Сводка оценок</h3>

      <div className="flex items-end gap-2">
        <span className="text-3xl font-bold leading-none">
          {average === null ? "—" : average.toFixed(1)}
        </span>
        <span className="pb-0.5 text-xs leading-tight text-gray-500 dark:text-gray-400">
          из 5
          <br />
          {formatReviewCount(total)}
        </span>
      </div>

      <ul className="mt-4 space-y-1.5">
        {distribution.map(({ stars, count }) => {
          const percent = total > 0 ? (count / total) * 100 : 0;

          return (
            <li key={stars} className="flex items-center gap-2 text-xs">
              <span className="w-6 shrink-0 text-right tabular-nums text-gray-600 dark:text-gray-400">
                {stars} ★
              </span>
              <span
                aria-hidden
                className="h-2 flex-1 overflow-hidden rounded bg-gray-200 dark:bg-gray-700"
              >
                <span
                  className="block h-full rounded bg-amber-400"
                  style={{ width: `${percent}%` }}
                />
              </span>
              <span className="w-7 shrink-0 text-right tabular-nums text-gray-600 dark:text-gray-400">
                {count}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
