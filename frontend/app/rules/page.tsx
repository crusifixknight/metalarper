import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getRules, type RuleSection } from "@/lib/api";

export const metadata: Metadata = {
  title: "Правила сайта — Metalarper",
  description: "Правила поведения и публикации на Metalarper.",
};

export default function RulesPage() {
  return (
    <main className="mx-auto w-full max-w-3xl p-4 font-sans text-sm">
      <Link
        href="/"
        className="inline-block text-blue-600 hover:underline dark:text-blue-400"
      >
        ← В каталог
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Правила сайта</h1>
      <p className="mt-2 text-gray-500 dark:text-gray-400">
        Пользуясь сайтом, вы соглашаетесь с правилами ниже.
      </p>

      <Suspense fallback={<RulesSkeleton />}>
        <RulesList />
      </Suspense>
    </main>
  );
}

async function RulesList() {
  let rules: RuleSection[];

  try {
    rules = await getRules();
  } catch {
    return (
      <p className="mt-6 rounded border border-gray-200 bg-gray-50 p-3 text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
        Не удалось загрузить правила. Попробуйте обновить страницу позже.
      </p>
    );
  }

  if (rules.length === 0) {
    return (
      <p className="mt-6 rounded border border-gray-200 bg-gray-50 p-3 text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
        Правила пока не опубликованы.
      </p>
    );
  }

  return (
    <ol className="mt-6 space-y-4">
      {rules.map((rule, index) => (
        <li
          key={rule.id}
          className="rounded border border-gray-200 p-4 dark:border-gray-800"
        >
          <h2 className="flex gap-2 text-base font-semibold">
            <span aria-hidden className="text-blue-600 dark:text-blue-400">
              {index + 1}.
            </span>
            <span>{rule.title}</span>
          </h2>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-gray-700 dark:text-gray-300">
            {rule.body}
          </p>
        </li>
      ))}
    </ol>
  );
}

function RulesSkeleton() {
  return (
    <div aria-hidden className="mt-6 animate-pulse space-y-4">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          className="rounded border border-gray-200 p-4 dark:border-gray-800"
        >
          <div className="mb-3 h-4 w-1/3 rounded bg-gray-200 dark:bg-gray-800" />
          <div className="mb-2 h-3.5 w-full rounded bg-gray-200 dark:bg-gray-800" />
          <div className="h-3.5 w-2/3 rounded bg-gray-200 dark:bg-gray-800" />
        </div>
      ))}
    </div>
  );
}
