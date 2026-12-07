import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import GameMiniCard from "@/components/GameMiniCard";
import {
  ApiError,
  getDeveloper,
  type DeveloperProfile,
  type GameBrief,
} from "@/lib/api";

type StudioPageProps = {
  params: Promise<{ slug: string }>;
};

export default function StudioPage({ params }: StudioPageProps) {
  return (
    <main className="mx-auto max-w-5xl p-4 font-sans text-sm">
      <Link
        href="/"
        className="mb-4 inline-block text-blue-600 hover:underline dark:text-blue-400"
      >
        ← В каталог
      </Link>

      <Suspense fallback={<StudioSkeleton />}>
        <StudioDetails params={params} />
      </Suspense>
    </main>
  );
}

async function StudioDetails({ params }: StudioPageProps) {
  const { slug } = await params;

  let studio: DeveloperProfile;

  try {
    studio = await getDeveloper(slug);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }

    throw error;
  }

  return (
    <>
      <header className="mb-8">
        <h1 className="text-2xl font-bold break-words">{studio.name}</h1>
        <p className="mt-1 text-gray-500 dark:text-gray-400">
          Компания в каталоге Metalarper: разработанные и изданные игры.
        </p>
      </header>

      <GameSection
        title="Разработанные игры"
        games={studio.developed_games}
        emptyText="У этой компании пока нет игр в роли разработчика."
      />

      <GameSection
        title="Изданные игры"
        games={studio.published_games}
        emptyText="У этой компании пока нет игр в роли издателя."
      />
    </>
  );
}

type GameSectionProps = {
  title: string;
  games: GameBrief[];
  emptyText: string;
};

function GameSection({ title, games, emptyText }: GameSectionProps) {
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {games.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {games.map((game) => (
            <GameMiniCard key={game.id} game={game} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-500 dark:text-gray-400">{emptyText}</p>
      )}
    </section>
  );
}

function StudioSkeleton() {
  return (
    <div aria-hidden className="animate-pulse">
      <div className="mb-2 h-7 w-56 rounded bg-gray-200 dark:bg-gray-800" />
      <div className="mb-8 h-3.5 w-80 max-w-full rounded bg-gray-200 dark:bg-gray-800" />
      {Array.from({ length: 2 }, (_, section) => (
        <div key={section} className="mt-8 first:mt-0">
          <div className="mb-3 h-5 w-48 rounded bg-gray-200 dark:bg-gray-800" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index}>
                <div className="mb-2 aspect-[2/3] rounded bg-gray-200 dark:bg-gray-800" />
                <div className="h-4 w-3/4 rounded bg-gray-200 dark:bg-gray-800" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
