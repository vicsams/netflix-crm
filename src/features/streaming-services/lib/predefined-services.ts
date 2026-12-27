export type PredefinedService = {
  id: string;
  name: string;
  logoUrl: string;
  aliases: string[];
};

export const PREDEFINED_SERVICES: PredefinedService[] = [
  {
    id: "netflix",
    name: "Netflix",
    logoUrl: "/logos/netflix.png",
    aliases: ["netflix"],
  },
  {
    id: "hbo-max",
    name: "HBO Max",
    logoUrl: "/logos/hbo-max.png",
    aliases: ["hbo max", "hbo", "max"],
  },
  {
    id: "prime-video",
    name: "Prime Video",
    logoUrl: "/logos/prime-video.png",
    aliases: ["prime video", "amazon prime", "amazon prime video", "prime"],
  },
  {
    id: "crunchyroll",
    name: "Crunchyroll",
    logoUrl: "/logos/crunchyroll.png",
    aliases: ["crunchyroll"],
  },
  {
    id: "disney-plus",
    name: "Disney+",
    logoUrl: "/logos/disney-plus.png",
    aliases: ["disney+", "disney plus", "disney"],
  },
  {
    id: "spotify",
    name: "Spotify",
    logoUrl: "/logos/spotify.png",
    aliases: ["spotify"],
  },
  {
    id: "apple-music",
    name: "Apple Music",
    logoUrl: "/logos/apple-music.png",
    aliases: ["apple music"],
  },
  {
    id: "youtube-music",
    name: "YouTube Music",
    logoUrl: "/logos/youtube-music.png",
    aliases: ["youtube music", "yt music"],
  },
  {
    id: "apple-tv-plus",
    name: "Apple TV+",
    logoUrl: "/logos/apple-tv-plus.svg",
    aliases: ["apple tv+", "apple tv plus", "apple tv"],
  },
  {
    id: "paramount-plus",
    name: "Paramount+",
    logoUrl: "/logos/paramount-plus.png",
    aliases: ["paramount+", "paramount plus", "paramount"],
  },
];

function normalizeName(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function matchPredefinedService(
  serviceName?: string | null,
): PredefinedService | null {
  if (!serviceName) return null;
  const normalized = normalizeName(serviceName);
  if (!normalized) return null;

  for (const service of PREDEFINED_SERVICES) {
    if (service.aliases.includes(normalized)) return service;
  }
  for (const service of PREDEFINED_SERVICES) {
    if (
      service.aliases.some(
        (alias) => alias.length >= 4 && normalized.includes(alias),
      )
    ) {
      return service;
    }
  }
  return null;
}

export function resolveServiceLogo(
  serviceName?: string | null,
  imageUrl?: string | null,
): string | null {
  if (imageUrl?.trim()) return imageUrl.trim();
  return matchPredefinedService(serviceName)?.logoUrl ?? null;
}

export function isVercelBlobUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.hostname.endsWith(".public.blob.vercel-storage.com");
  } catch {
    return false;
  }
}
