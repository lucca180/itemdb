/**
 * Timed Home teaser schedule (target times in BRT / UTC-3):
 * - Phase 1 (Dec 8 17:00 BRT -> Fri Dec 11 14:00 BRT): redacted bar above the Home hero logo,
 *   lifting one character per milestone with a live countdown to Dec 11 14:00 BRT.
 * - Phase 2 (Fri Dec 11 14:00 BRT -> Tue Dec 15 14:00 BRT): revealed bar on Home linking to the
 *   target route, keeping the countdown to Dec 15 14:00 BRT.
 * - Phase 3 (Tue Dec 15 14:00 BRT+): Home bar disappears and the header badge takes over.
 */

const decodeUtf8 = (b64: string) =>
  typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('utf8');

const getTeaserText = () => process.env.HOME_TEASER_TEXT || decodeUtf8('UkVWSUVXIDIwMjY=');

export const getTeaserHref = () => process.env.HOME_TEASER_HREF || decodeUtf8('L3Jldmlldw==');

/** Converts a December 2026 BRT (UTC-3) wall time to UTC epoch ms. */
const brtDec2026 = (day: number, hour: number, minute = 0) =>
  Date.UTC(2026, 11, day, hour + 3, minute, 0);

export const TEASER_START_MS = brtDec2026(8, 17, 0);
export const TEASER_REVEAL_AT_MS = brtDec2026(11, 14, 0);
export const TEASER_LAUNCH_AT_MS = brtDec2026(15, 14, 0);

const TEASER_REVEAL_STEPS: { index: number; atMs: number }[] = [
  { index: 3, atMs: brtDec2026(9, 2) },
  { index: 4, atMs: brtDec2026(9, 10) },
  { index: 1, atMs: brtDec2026(9, 18) },
  { index: 5, atMs: brtDec2026(10, 2) },
  { index: 8, atMs: brtDec2026(10, 10) },
  { index: 2, atMs: brtDec2026(10, 18) },
  { index: 9, atMs: brtDec2026(11, 0) },
  { index: 7, atMs: brtDec2026(11, 6) },
  { index: 10, atMs: brtDec2026(11, 11) },
  { index: 0, atMs: TEASER_REVEAL_AT_MS },
];

/** Sorted boundary list for `getCachedNowUntil` so the Home cache invalidates right on schedule. */
export const HOME_TEASER_TRANSITIONS: number[] = [
  ...TEASER_REVEAL_STEPS.map((step) => step.atMs),
  TEASER_LAUNCH_AT_MS,
];

export type HomeTeaserPhase = 'redacted' | 'revealed';

export type HomeTeaserSnapshot = {
  phase: HomeTeaserPhase;
  /** Masked characters for the client (`null` = censored black bar, `' '` = word gap). */
  slots: (string | null)[];
  href: string | null;
  startMs: number;
  targetMs: number;
  initialNowMs: number;
};

/**
 * Returns the Home bar snapshot for `nowMs`, or `null` once Phase 3 starts (Dec 15 14:00 BRT)
 * and the Home bar hands off to the header badge.
 */
export function getHomeTeaserSnapshot(nowMs: number): HomeTeaserSnapshot | null {
  if (nowMs >= TEASER_LAUNCH_AT_MS) return null;

  const phrase = getTeaserText();
  const isRevealed = nowMs >= TEASER_REVEAL_AT_MS;
  const revealedIndices = new Set<number>();

  if (isRevealed) {
    TEASER_REVEAL_STEPS.forEach((step) => revealedIndices.add(step.index));
  } else {
    TEASER_REVEAL_STEPS.forEach((step) => {
      if (nowMs >= step.atMs) revealedIndices.add(step.index);
    });
  }

  const slots: (string | null)[] = phrase.split('').map((ch, idx) => {
    if (ch === ' ') return ' ';
    return revealedIndices.has(idx) ? ch : null;
  });

  return {
    phase: isRevealed ? 'revealed' : 'redacted',
    slots,
    href: isRevealed ? getTeaserHref() : null,
    startMs: isRevealed ? TEASER_REVEAL_AT_MS : TEASER_START_MS,
    targetMs: isRevealed ? TEASER_LAUNCH_AT_MS : TEASER_REVEAL_AT_MS,
    initialNowMs: nowMs,
  };
}

export function isHeaderTeaserActive(nowMs: number) {
  return nowMs >= TEASER_LAUNCH_AT_MS;
}
