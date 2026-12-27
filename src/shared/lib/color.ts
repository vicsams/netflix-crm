// WCAG 2.1 relative luminance and contrast helpers for picking legible
// service accent colors against dark card surfaces.

function parseHexColor(hex: string): [number, number, number] | null {
  const normalized = hex.trim().replace(/^#/, "");
  if (normalized.length === 3 && /^[0-9a-fA-F]{3}$/.test(normalized)) {
    return [
      parseInt(normalized[0] + normalized[0], 16),
      parseInt(normalized[1] + normalized[1], 16),
      parseInt(normalized[2] + normalized[2], 16),
    ];
  }
  if (normalized.length === 6 && /^[0-9a-fA-F]{6}$/.test(normalized)) {
    return [
      parseInt(normalized.slice(0, 2), 16),
      parseInt(normalized.slice(2, 4), 16),
      parseInt(normalized.slice(4, 6), 16),
    ];
  }
  return null;
}

function channelToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  return (
    0.2126 * channelToLinear(r) +
    0.7152 * channelToLinear(g) +
    0.0722 * channelToLinear(b)
  );
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const a = parseHexColor(hexA);
  const b = parseHexColor(hexB);
  if (!a || !b) return 0;

  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Returns `preferredHex` when it meets the minimum contrast ratio against
// `surfaceHex` (default 3:1, WCAG AA for non-text UI indicators); otherwise
// falls back to `fallbackHex`.
export function pickAccessibleAccentColor(
  surfaceHex: string,
  preferredHex: string | null | undefined,
  fallbackHex: string | null | undefined,
  minRatio = 3,
): string | null {
  if (preferredHex && getContrastRatio(surfaceHex, preferredHex) >= minRatio) {
    return preferredHex;
  }
  return fallbackHex ?? preferredHex ?? null;
}
