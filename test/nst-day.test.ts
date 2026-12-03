import { describe, expect, it } from 'vitest';
import { getNextNSTDayStart, getNSTDayStart } from '@utils/utils';

const at = (iso: string) => Date.parse(iso);
const iso = (ms: number) => new Date(ms).toISOString();

describe('NST day boundaries', () => {
  it.each([
    // PST (UTC-8): NST midnight is 08:00 UTC
    ['2026-12-03T22:00:00.000Z', '2026-12-03T08:00:00.000Z', '2026-12-04T08:00:00.000Z'],
    ['2026-12-04T07:59:59.999Z', '2026-12-03T08:00:00.000Z', '2026-12-04T08:00:00.000Z'],
    ['2026-12-04T08:00:00.000Z', '2026-12-04T08:00:00.000Z', '2026-12-05T08:00:00.000Z'],
    // PDT (UTC-7): NST midnight is 07:00 UTC
    ['2026-07-04T12:00:00.000Z', '2026-07-04T07:00:00.000Z', '2026-07-05T07:00:00.000Z'],
    // Month and year rollover
    ['2026-12-31T20:00:00.000Z', '2026-12-31T08:00:00.000Z', '2027-01-01T08:00:00.000Z'],
    // DST starts on 2026-03-08 at 2am: the day starts in PST and the next one in PDT
    ['2026-03-08T12:00:00.000Z', '2026-03-08T08:00:00.000Z', '2026-03-09T07:00:00.000Z'],
    // DST ends on 2026-11-01 at 2am: the day starts in PDT and the next one in PST
    ['2026-11-01T12:00:00.000Z', '2026-11-01T07:00:00.000Z', '2026-11-02T08:00:00.000Z'],
  ])('at %s the day starts at %s and the next at %s', (now, start, next) => {
    expect(iso(getNSTDayStart(at(now)))).toBe(start);
    expect(iso(getNextNSTDayStart(at(now)))).toBe(next);
  });
});
