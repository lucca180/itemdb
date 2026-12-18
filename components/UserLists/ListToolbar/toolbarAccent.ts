import Color from 'color';

export type ListToolbarAccent = {
  solidBg: string;
  solidHoverBg: string;
  solidText: string;
  subtleBg: string;
  subtleHoverBg: string;
  subtleBorder: string;
  subtleText: string;
  subtleBadgeBg: string;
  subtleBadgeText: string;
  resetText: string;
};

/**
 * Normalizes a list's `colorHex` for dark-mode readability so very dark, neon,
 * or pastel list themes still produce crisp active states on toolbar controls.
 */
export function buildListToolbarAccent(colorHex?: string | null): ListToolbarAccent {
  const rawHex = colorHex || '#4A5568';
  let parsed = Color('#4A5568');
  try {
    parsed = Color(rawHex);
  } catch {
    parsed = Color('#4A5568');
  }

  const hsl = parsed.hsl();
  const rawSat = hsl.saturationl();
  const rawLight = hsl.lightness();
  const normalizedSat = rawSat < 10 ? rawSat : Math.min(76, Math.max(38, rawSat));
  const normalizedLight = Math.min(62, Math.max(42, rawLight));
  const accent = Color.hsl(hsl.hue(), normalizedSat, normalizedLight);

  const isLight = accent.isLight();
  const solidText = isLight ? '#111827' : '#FFFFFF';
  const solidHoverBg = isLight ? accent.darken(0.08).hex() : accent.lighten(0.1).hex();
  const readableTint = Color.hsl(hsl.hue(), Math.min(82, normalizedSat), 78).hex();

  return {
    solidBg: accent.hex(),
    solidHoverBg,
    solidText,
    subtleBg: accent.alpha(0.22).rgb().string(),
    subtleHoverBg: accent.alpha(0.32).rgb().string(),
    subtleBorder: accent.alpha(0.58).rgb().string(),
    subtleText: readableTint,
    subtleBadgeBg: accent.hex(),
    subtleBadgeText: solidText,
    resetText: readableTint,
  };
}
