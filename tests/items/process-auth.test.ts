import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

const checkAuthMock = vi.hoisted(() => vi.fn());
const processQueueMock = vi.hoisted(() => vi.fn());

vi.mock('@utils/googleCloud', () => ({ CheckAuth: checkAuthMock }));
vi.mock('@utils/item/processItemQueue', () => ({ processItemProcessQueue: processQueueMock }));

import handle from '@pages/api/v1/items/process';

function mockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: unknown) {
      this.body = data;
      return this;
    },
  };
  return res as typeof res & NextApiResponse;
}

const makeReq = (headers: Record<string, string | undefined> = {}) =>
  ({ method: 'POST', headers, body: {}, query: {} }) as unknown as NextApiRequest;

describe('POST /api/v1/items/process authorization', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origTarnumKey = process.env.TARNUM_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.TARNUM_KEY;
    checkAuthMock.mockResolvedValue({ user: null });
    processQueueMock.mockResolvedValue({
      itemAddList: [],
      itemColorAddList: [],
      manualChecks: [],
    });
  });

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
    if (origTarnumKey === undefined) delete process.env.TARNUM_KEY;
    else process.env.TARNUM_KEY = origTarnumKey;
  });

  test('rejects unauthenticated requests when TARNUM_KEY is unset', async () => {
    const res = mockRes();
    await handle(makeReq(), res);

    expect(res.statusCode).toBe(401);
    expect(processQueueMock).not.toHaveBeenCalled();
  });

  test('rejects arbitrary Bearer header when CheckAuth fails', async () => {
    process.env.TARNUM_KEY = 'secret-key';
    checkAuthMock.mockRejectedValue(new Error('invalid session'));
    const res = mockRes();

    await handle(makeReq({ authorization: 'Bearer forged-token' }), res);

    expect(res.statusCode).toBe(401);
    expect(processQueueMock).not.toHaveBeenCalled();
  });

  test('allows matching TARNUM_KEY', async () => {
    process.env.TARNUM_KEY = 'secret-key';
    const res = mockRes();

    await handle(makeReq({ authorization: 'secret-key' }), res);

    expect(res.statusCode).toBe(200);
    expect(processQueueMock).toHaveBeenCalledOnce();
  });

  test('allows authenticated admin user', async () => {
    process.env.TARNUM_KEY = 'secret-key';
    checkAuthMock.mockResolvedValue({ user: { isAdmin: true } });
    const res = mockRes();

    await handle(makeReq(), res);

    expect(res.statusCode).toBe(200);
    expect(processQueueMock).toHaveBeenCalledOnce();
  });

  test('rejects authenticated non-admin user', async () => {
    process.env.TARNUM_KEY = 'secret-key';
    checkAuthMock.mockResolvedValue({ user: { isAdmin: false } });
    const res = mockRes();

    await handle(makeReq(), res);

    expect(res.statusCode).toBe(401);
    expect(processQueueMock).not.toHaveBeenCalled();
  });
});
