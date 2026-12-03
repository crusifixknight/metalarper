import Image from "next/image";
import Link from "next/link";

import { resolveMediaUrl } from "@/lib/api";

type UserAvatarProps = {
  username: string;
  /** Absolute or relative avatar URL; `null` renders the initial. */
  avatar: string | null;
  /** Square size in pixels. */
  size?: number;
  className?: string;
};

/**
 * Clickable avatar that always links to the public profile. Used in the header
 * and next to review/reply authors; without an uploaded image it falls back to
 * the first letter of the username.
 */
export default function UserAvatar({
  username,
  avatar,
  size = 32,
  className = "",
}: UserAvatarProps) {
  const src = resolveMediaUrl(avatar);

  return (
    <Link
      href={`/users/${encodeURIComponent(username)}`}
      title={username}
      aria-label={`Профиль ${username}`}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-slate-200 to-slate-300 font-semibold text-slate-500 hover:ring-2 hover:ring-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:from-slate-700 dark:to-slate-800 dark:text-slate-300 ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(11, size * 0.42) }}
    >
      {src ? (
        <Image
          src={src}
          alt=""
          width={size}
          height={size}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{username.slice(0, 1).toUpperCase()}</span>
      )}
    </Link>
  );
}
