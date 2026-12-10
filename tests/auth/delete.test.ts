import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

const calls = vi.hoisted(() => [] as string[]);
const prismaMock = vi.hoisted(() => {
  const op = (name: string, result: unknown = { count: 0 }) =>
    vi.fn<(...args: any[]) => unknown>(() => {
      calls.push(name);
      return result;
    });

  return {
    userList: { updateMany: op('userList', { count: 2 }) },
    ncTrade: { updateMany: op('ncTrade', { count: 3 }) },
    feedbacks: { deleteMany: op('feedbacksDelete') },
    $executeRaw: op('feedbacksClean', 1),
    dataCollecting: { updateMany: op('dataCollecting') },
    actionLogs: { updateMany: op('actionLogs') },
    user: { delete: op('userDelete') },
    $transaction: vi.fn((ops: unknown[]) => Promise.all(ops)),
  };
});
const checkAuthMock = vi.hoisted(() => vi.fn());
const createLogMock = vi.hoisted(() => vi.fn());

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: checkAuthMock }));
vi.mock('@services/ActionLogService', () => ({ LogService: { createLog: createLogMock } }));
vi.mock('@utils/auth/userCache', () => ({ invalidateCachedUser: vi.fn() }));

import handle from '@pages/api/auth/delete';

const USER = { id: 'user-1', email: 'user@example.com', isAdmin: false };

function mockRes() {
  const res = {
    statusCode: 200,
    setHeader: vi.fn(),
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json() {
      return this;
    },
  };
  return res as unknown as typeof res & NextApiResponse;
}

const run = async (confirmMail: string) => {
  const res = mockRes();
  await handle({ method: 'POST', body: { confirmMail } } as NextApiRequest, res);
  return res;
};

describe('POST /api/auth/delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.length = 0;
    checkAuthMock.mockResolvedValue({ user: USER });
  });

  test('cleans every row that stays before deleting the user, in one transaction', async () => {
    const res = await run(USER.email);

    expect(res.statusCode).toBe(200);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(7);
    expect(calls.at(-1)).toBe('userDelete');
  });

  test('removes the ip from what stays', async () => {
    await run(USER.email);

    expect(prismaMock.ncTrade.updateMany.mock.calls[0][0].data.ip_address).toBeNull();
    expect(prismaMock.actionLogs.updateMany.mock.calls[0][0].data.ip_address).toBeNull();
    expect(prismaMock.dataCollecting.updateMany.mock.calls[0][0].data.ip_address).toBe('-1');
  });

  test('deletes private messages only, including the ones sent while logged out', async () => {
    await run(USER.email);

    const { where } = prismaMock.feedbacks.deleteMany.mock.calls[0][0];
    expect(where.type.in).toEqual(['feedback', 'officialApply', 'reportFeedback']);
    expect(where.OR).toEqual([{ user_id: USER.id }, { email: USER.email }]);
  });

  test('logs the deleted id as the subject, never the email', async () => {
    await run(USER.email);

    expect(createLogMock).toHaveBeenCalledTimes(1);
    const [type, , subjectId, uid] = createLogMock.mock.calls[0];
    expect([type, subjectId]).toEqual(['deleteUser', USER.id]);
    expect(uid).toBeUndefined(); // the user row is gone, so it can't be the author
    expect(JSON.stringify(createLogMock.mock.calls[0])).not.toContain(USER.email);
  });

  test('touches nothing for a wrong email or an admin', async () => {
    expect((await run('other@example.com')).statusCode).toBe(404);

    checkAuthMock.mockResolvedValue({ user: { ...USER, isAdmin: true } });
    expect((await run(USER.email)).statusCode).toBe(403);

    expect(calls).toEqual([]);
  });
});
