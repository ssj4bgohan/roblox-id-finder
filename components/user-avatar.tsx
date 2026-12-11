"use client";

import { useState } from "react";
import { pixelAvatar } from "@/lib/avatar";
import type { RobloxUser } from "@/lib/types";

interface UserAvatarProps {
  user: Pick<RobloxUser, "id" | "name" | "avatar">;
  size?: number;
  className?: string;
}

export function UserAvatar({ user, size = 56, className = "" }: UserAvatarProps) {
  const [failed, setFailed] = useState(false);
  const source = user.avatar && !failed ? user.avatar : pixelAvatar(user.id);

  return (
    <span
      className={`avatar ${className}`.trim()}
      style={{ width: size, height: size }}
    >
      <img
        src={source}
        alt={`Avatar de ${user.name}`}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
