import { redis, withRedisTimeout } from '@utils/api/redis';
import {
  REVIEW_2026_POLL_KEY,
  REVIEW_2026_POLL_TTL_SECONDS,
  Review2026PollOptionId,
  isValidReview2026PollOption,
  normalizePollCounts,
} from '@utils/review2026Poll';

// Local dev fallback when Redis is disabled (NODE_ENV === 'development').
const globalForPoll = globalThis as unknown as {
  review2026PollFallback?: Record<string, number>;
};

const getFallbackStore = () => {
  if (!globalForPoll.review2026PollFallback) {
    globalForPoll.review2026PollFallback = {};
  }
  return globalForPoll.review2026PollFallback;
};

async function readCounts() {
  if (redis) {
    const raw = await withRedisTimeout(redis.hgetall(REVIEW_2026_POLL_KEY), 500);
    return normalizePollCounts(raw);
  }

  return normalizePollCounts(getFallbackStore());
}

async function incrementOption(option: Review2026PollOptionId) {
  if (redis) {
    await redis
      .multi()
      .hincrby(REVIEW_2026_POLL_KEY, option, 1)
      .expire(REVIEW_2026_POLL_KEY, REVIEW_2026_POLL_TTL_SECONDS)
      .exec();

    return readCounts();
  }

  const store = getFallbackStore();
  store[option] = (store[option] ?? 0) + 1;
  return normalizePollCounts(store);
}

export async function GET() {
  try {
    const data = await readCounts();
    return Response.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('review-2026 poll GET error', error);
    return Response.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { option?: unknown } | null;
  if (!isValidReview2026PollOption(body?.option)) {
    return Response.json({ error: 'Invalid poll option' }, { status: 400 });
  }

  try {
    const data = await incrementOption(body.option);
    return Response.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('review-2026 poll POST error', error);
    return Response.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
