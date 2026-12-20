import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const s3SendMock = vi.hoisted(() => vi.fn());

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = s3SendMock;
  },
  PutObjectCommand: class {},
  CopyObjectCommand: class {},
  HeadObjectCommand: class {},
  ListObjectsV2Command: class {},
  GetObjectCommand: class {},
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn(),
}));

import {
  copyS3Object,
  deleteFromS3,
  fileExists,
  getFolderMeta,
  isR2Configured,
  uploadToS3,
} from '@utils/r2Storage';

describe('r2Storage graceful degradation without credentials', () => {
  const savedAccessKey = process.env.R2_ACCESS_KEY_ID;
  const savedSecretKey = process.env.R2_SECRET_ACCESS_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
  });

  afterEach(() => {
    if (savedAccessKey === undefined) delete process.env.R2_ACCESS_KEY_ID;
    else process.env.R2_ACCESS_KEY_ID = savedAccessKey;
    if (savedSecretKey === undefined) delete process.env.R2_SECRET_ACCESS_KEY;
    else process.env.R2_SECRET_ACCESS_KEY = savedSecretKey;
  });

  test('isR2Configured is false when either credential is missing', () => {
    expect(isR2Configured()).toBe(false);

    process.env.R2_ACCESS_KEY_ID = 'key-only';
    expect(isR2Configured()).toBe(false);

    process.env.R2_SECRET_ACCESS_KEY = 'secret-too';
    expect(isR2Configured()).toBe(true);
  });

  test('storage helpers no-op cleanly without invoking S3 when unconfigured', async () => {
    await expect(fileExists('items/test.gif')).resolves.toBe(false);
    await expect(
      uploadToS3('items/test.gif', Buffer.from('gif'), 'image/gif')
    ).resolves.toBeUndefined();
    await expect(copyS3Object('a.png', 'b.png')).resolves.toBeUndefined();
    await expect(deleteFromS3('a.png')).resolves.toBeUndefined();
    await expect(getFolderMeta('')).resolves.toEqual([]);

    expect(s3SendMock).not.toHaveBeenCalled();
  });

  test('storage helpers call S3 when credentials are configured', async () => {
    process.env.R2_ACCESS_KEY_ID = 'key';
    process.env.R2_SECRET_ACCESS_KEY = 'secret';
    s3SendMock.mockResolvedValue({ Contents: [{ Key: 'items.sql.gz', Size: 123 }] });

    const meta = await getFolderMeta('', 'dumps');

    expect(s3SendMock).toHaveBeenCalledOnce();
    expect(meta).toHaveLength(1);
    expect(meta[0].Key).toBe('items.sql.gz');
  });
});
