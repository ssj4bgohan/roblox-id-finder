"use client";

import { useEffect, useRef, useState } from "react";
import { pixelAvatar } from "@/lib/avatar";
import type { RobloxUser } from "@/lib/types";

interface UserAvatarProps {
  user: Pick<RobloxUser, "id" | "name" | "avatar">;
  size?: number;
  className?: string;
}

function getInitials(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9]/g, "");
  return (cleaned.slice(0, 2) || "?").toUpperCase();
}

export function UserAvatar({ user, size = 56, className = "" }: UserAvatarProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const source = user.avatar && !failed ? user.avatar : pixelAvatar(user.id);

  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) setLoaded(true);
  }, [source]);

  return (
    <span
      className={`avatar ${className}`.trim()}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.32)),
      }}
    >
      {!loaded ? (
        <span className="avatar-initials" aria-hidden="true">
          {getInitials(user.name)}
        </span>
      ) : null}

      <img
        key={source}
        ref={imgRef}
        src={source}
        alt={`Avatar de ${user.name}`}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={loaded ? "is-loaded" : ""}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </span>
  );
}
