import Link from "next/link";

/** Site footer: the rules link is the only public entry point to /rules. */
export default function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-gray-200 dark:border-gray-800">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 p-4 text-xs text-gray-500 dark:text-gray-400">
        <span>Metalarper</span>
        <Link
          href="/rules"
          className="font-medium hover:text-blue-600 hover:underline dark:hover:text-blue-400"
        >
          Правила сайта
        </Link>
      </div>
    </footer>
  );
}
