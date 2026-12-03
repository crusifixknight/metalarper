"use client";

import { useState } from "react";

import AvatarForm from "@/components/profile/AvatarForm";
import BioForm from "@/components/profile/BioForm";

type ProfileEditorProps = {
  avatarUrl: string | null;
  username: string;
  bio: string;
};

/**
 * Owner-only edit mode: reveals the avatar upload and the «о себе» editor,
 * and hides them again when the user is done.
 */
export default function ProfileEditor({
  avatarUrl,
  username,
  bio,
}: ProfileEditorProps) {
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="mt-4 rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
      >
        Редактировать профиль
      </button>
    );
  }

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Редактирование профиля</h2>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="rounded border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          Готово
        </button>
      </div>

      <AvatarForm avatarUrl={avatarUrl} username={username} />
      <BioForm bio={bio} />
    </div>
  );
}
