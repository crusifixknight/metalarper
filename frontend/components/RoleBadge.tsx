/**
 * Small role marker next to a username.
 *
 * Purely visual: access control lives in the backend permissions and in the
 * server-side moderator guard.
 */
export default function RoleBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300 ${className}`}
    >
      Модератор
    </span>
  );
}
