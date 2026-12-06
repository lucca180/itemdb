import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REVIEW_2026_POLL_KEY } from '@utils/review2026Poll';

const { mockRedis } = vi.hoisted(() => {
  const RedisMockCtor = require('ioredis-mock');
  return { mockRedis: new RedisMockCtor() };
});

vi.mock('@utils/api/redis', () => ({
  redis: mockRedis,
  withRedisTimeout: async <T>(promise: Promise<T>) => promise,
}));

import { GET, POST } from '@app/api/review-2026/poll/route';

describe('/api/review-2026/poll', () => {
  beforeEach(async () => {
    await mockRedis.del(REVIEW_2026_POLL_KEY);
  });

  it('returns zeroed counts before any votes', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      counts: {
        'cool-negg': 0,
        'seasonal-pea': 0,
        'coffee-marshmallows': 0,
      },
      total: 0,
    });
  });

  it('increments the voted option in Redis and returns updated totals', async () => {
    const post1 = await POST(
      new Request('http://localhost/api/review-2026/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ option: 'seasonal-pea' }),
      })
    );
    expect(post1.status).toBe(200);
    expect(await post1.json()).toEqual({
      counts: {
        'cool-negg': 0,
        'seasonal-pea': 1,
        'coffee-marshmallows': 0,
      },
      total: 1,
    });

    const post2 = await POST(
      new Request('http://localhost/api/review-2026/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ option: 'coffee-marshmallows' }),
      })
    );
    expect(post2.status).toBe(200);
    expect(await post2.json()).toEqual({
      counts: {
        'cool-negg': 0,
        'seasonal-pea': 1,
        'coffee-marshmallows': 1,
      },
      total: 2,
    });

    const getRes = await GET();
    expect(await getRes.json()).toEqual({
      counts: {
        'cool-negg': 0,
        'seasonal-pea': 1,
        'coffee-marshmallows': 1,
      },
      total: 2,
    });
  });

  it('rejects invalid poll options with 400', async () => {
    const res = await POST(
      new Request('http://localhost/api/review-2026/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ option: 'not-a-real-option' }),
      })
    );
    expect(res.status).toBe(400);
  });
});
