import type { ColorInstance } from 'color';

// The page wash (nav tint + header) needs to stay visible over the dark background but not
// blow out to near-white either — clamp its HSL lightness into a legible band.
const MIN_MAIN_LIGHTNESS = 30;
const MAX_MAIN_LIGHTNESS = 75;

export function normalizeMainLightness(color: ColorInstance): ColorInstance {
  const lightness = color.lightness();
  const clamped = Math.min(Math.max(lightness, MIN_MAIN_LIGHTNESS), MAX_MAIN_LIGHTNESS);
  return clamped === lightness ? color : color.lightness(clamped);
}
