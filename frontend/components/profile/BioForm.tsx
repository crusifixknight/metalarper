"use client";

import { useActionState } from "react";

import { updateProfileAction } from "@/app/actions/profile";
import { BIO_MAX_LENGTH, type BioFormState } from "@/lib/profile-form";

const INITIAL_STATE: BioFormState = { status: "idle" };

type BioFormProps = {
  bio: string;
};

/** Owner-only text editor for the public «о себе» field. */
export default function BioForm({ bio }: BioFormProps) {
  const [state, formAction, isSaving] = useActionState(
    updateProfileAction,
    INITIAL_STATE,
  );

  return (
    <section className="mt-6 rounded border border-gray-200 p-4 dark:border-gray-800">
      <h2 className="mb-1 text-sm font-semibold">О себе</h2>
      <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">
        Короткое описание профиля, до {BIO_MAX_LENGTH} символов.
      </p>

      <form action={formAction}>
        <label className="sr-only" htmlFor="profile-bio">
          Текст о себе
        </label>
        <textarea
          id="profile-bio"
          name="bio"
          defaultValue={bio}
          maxLength={BIO_MAX_LENGTH}
          rows={4}
          className="w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-700 dark:bg-gray-900"
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isSaving}
            className="rounded border border-blue-300 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-blue-950"
          >
            {isSaving ? "Сохраняем…" : "Сохранить"}
          </button>
        </div>
      </form>

      {state.status === "error" && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      {state.status === "success" && (
        <p className="mt-2 text-xs text-green-700 dark:text-green-400">
          Профиль сохранён.
        </p>
      )}
    </section>
  );
}
