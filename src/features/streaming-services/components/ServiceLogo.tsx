"use client";

import Image from "next/image";
import { Tv } from "lucide-react";
import { resolveServiceLogo } from "@/features/streaming-services/lib/predefined-services";
import { cn } from "@/shared/lib/utils";

type ServiceLogoSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLASSES: Record<
  ServiceLogoSize,
  { box: string; img: string; px: number; text: string }
> = {
  xs: { box: "h-6 w-6 rounded-full p-1", img: "h-4 w-4", px: 20, text: "text-[10px]" },
  sm: { box: "h-7 w-7 rounded-full p-1", img: "h-5 w-5", px: 24, text: "text-[11px]" },
  md: { box: "h-10 w-10 rounded-full p-1.5", img: "h-6 w-6", px: 32, text: "text-xs" },
  lg: { box: "h-12 w-12 rounded-full p-2", img: "h-8 w-8", px: 40, text: "text-sm" },
};

export default function ServiceLogo({
  serviceName,
  imageUrl,
  size = "sm",
  className,
}: {
  serviceName?: string | null;
  imageUrl?: string | null;
  size?: ServiceLogoSize;
  className?: string;
}) {
  const src = resolveServiceLogo(serviceName, imageUrl);
  const cfg = SIZE_CLASSES[size];
  const label = serviceName?.trim() || "Servicio";

  if (!src) {
    const initials = label.slice(0, 2).toUpperCase();
    return (
      <span
        aria-hidden="true"
        className={cn(
          "bg-background/80 border-border/70 text-muted-foreground inline-flex shrink-0 items-center justify-center border font-semibold select-none",
          cfg.box,
          cfg.text,
          className,
        )}
      >
        {label === "Servicio" ? <Tv className="size-3.5" /> : initials}
      </span>
    );
  }

  // Light rounded badge guarantees crisp contrast on dark surfaces for both
  // dark-ink predefined logos (HBO Max, Disney+, Prime Video, Apple TV+) and
  // any custom user-uploaded logo
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden bg-white/95 shadow-xs ring-1 ring-black/10",
        cfg.box,
        className,
      )}
    >
      <Image
        src={src}
        alt={label}
        width={cfg.px}
        height={cfg.px}
        unoptimized={src.endsWith(".svg")}
        className="h-full w-full object-contain"
      />
    </span>
  );
}
