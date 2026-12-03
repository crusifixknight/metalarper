import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import ProfileGameCard from "@/components/profile/ProfileGameCard";
import ProfileGamePicker from "@/components/profile/ProfileGamePicker";
import ProfileEditor from "@/components/profile/ProfileEditor";
import {
  ApiError,
  getUserProfile,
  resolveMediaUrl,
  type GameBrief,
  type ProfileGameKind,
  type UserProfile,
} from "@/lib/api";
import { getCurrentUser } from "@/lib/session";

type ProfilePageProps = {
  params: Promise<{ username: string }>;
};

export default function ProfilePage({ params }: ProfilePageProps) {
  return (
    <main className="mx-auto max-w-5xl p-4 font-sans text-sm">
      <Link
        href="/"
        className="mb-4 inline-block text-blue-600 hover:underline dark:text-blue-400"
      >
        ← В каталог
      </Link>

      <Suspense fallback={<ProfileSkeleton />}>
        <ProfileDetails params={params} />
      </Suspense>
    </main>
  );
}

async function ProfileDetails({ params }: ProfilePageProps) {
  const { username } = await params;
  const currentUser = await getCurrentUser();

  let profile: UserProfile;

  try {
    profile = await getUserProfile(username);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }

    throw error;
  }

  const isOwner = currentUser?.id === profile.id;
  const avatar = resolveMediaUrl(profile.avatar);

  return (
    <>
      <header className="flex flex-wrap items-center gap-4">
        {avatar ? (
          <Image
            src={avatar}
            alt={`Аватар ${profile.username}`}
            width={96}
            height={96}
            className="h-24 w-24 rounded-full object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-slate-200 to-slate-300 text-3xl font-semibold text-slate-500 dark:from-slate-700 dark:to-slate-800 dark:text-slate-300"
          >
            {profile.username.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="min-w-0">
          <h1 className="text-2xl font-bold break-words">{profile.username}</h1>
          <p className="mt-1 text-gray-500 dark:text-gray-400">
            На сайте с {formatJoined(profile.date_joined)}
          </p>
          {profile.bio && (
            <p className="mt-2 max-w-2xl whitespace-pre-line leading-relaxed text-gray-700 dark:text-gray-300">
              {profile.bio}
            </p>
          )}
          {isOwner && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Это ваш профиль.
            </p>
          )}
        </div>
      </header>

      {isOwner && (
        <ProfileEditor
          avatarUrl={avatar}
          username={profile.username}
          bio={profile.bio}
        />
      )}

      {isOwner && (
        <ProfileGamePicker
          favoriteIds={profile.favorite_games.map((game) => game.id)}
          recentIds={profile.recent_games.map((game) => game.id)}
        />
      )}

      <ProfileGameList
        title="Избранное"
        games={profile.favorite_games}
        kind="favorite"
        isOwner={isOwner}
        emptyText={
          isOwner
            ? "В избранном пока пусто. Добавьте игру через поиск выше."
            : "Пользователь пока не добавил игры в избранное."
        }
      />

      <ProfileGameList
        title="Недавно играл"
        games={profile.recent_games}
        kind="recent"
        isOwner={isOwner}
        emptyText={
          isOwner
            ? "Список недавних игр пуст. Добавьте игру через поиск выше."
            : "Пользователь пока не добавил недавние игры."
        }
      />
    </>
  );
}

type ProfileGameListProps = {
  title: string;
  games: GameBrief[];
  kind: ProfileGameKind;
  isOwner: boolean;
  emptyText: string;
};

function ProfileGameList({
  title,
  games,
  kind,
  isOwner,
  emptyText,
}: ProfileGameListProps) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {games.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {games.map((game) => (
            <ProfileGameCard
              key={game.id}
              game={game}
              kind={kind}
              canRemove={isOwner}
            />
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-500 dark:text-gray-400">{emptyText}</p>
      )}
    </section>
  );
}

function formatJoined(date: string): string {
  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return date;
  }

  return new Intl.DateTimeFormat("ru-RU", { dateStyle: "long" }).format(
    parsed,
  );
}

function ProfileSkeleton() {
  return (
    <div aria-hidden className="animate-pulse">
      <div className="flex flex-wrap items-center gap-4">
        <div className="h-24 w-24 rounded-full bg-gray-200 dark:bg-gray-800" />
        <div>
          <div className="mb-2 h-7 w-40 rounded bg-gray-200 dark:bg-gray-800" />
          <div className="h-3.5 w-32 rounded bg-gray-200 dark:bg-gray-800" />
        </div>
      </div>
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index}>
            <div className="mb-2 aspect-[2/3] rounded bg-gray-200 dark:bg-gray-800" />
            <div className="h-4 w-3/4 rounded bg-gray-200 dark:bg-gray-800" />
          </div>
        ))}
      </div>
    </div>
  );
}
