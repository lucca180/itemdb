import { describe, expect, test, vi } from 'vitest';

const resendCtorMock = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('resend', () => ({ Resend: resendCtorMock }));
vi.mock('@pages/api/v1/items/[id_name]', () => ({ getItem: vi.fn() }));

import { pageRefLink, submitMailFeedback } from '@services/feedback/feedbackNotify';

describe('pageRefLink', () => {
  test('links relative paths to the site', () => {
    expect(pageRefLink('/item/blue-grundo-plushie')).toBe(
      '<a href="https://itemdb.com.br/item/blue-grundo-plushie">/item/blue-grundo-plushie</a>'
    );
  });

  test('keeps absolute http(s) urls', () => {
    expect(pageRefLink('https://itemdb.com.br/lists/foo?x=1')).toBe(
      '<a href="https://itemdb.com.br/lists/foo?x=1">https://itemdb.com.br/lists/foo?x=1</a>'
    );
  });

  test('never links other protocols and escapes html', () => {
    expect(pageRefLink('javascript:alert(1)')).toBe('javascript:alert(1)');
    expect(pageRefLink('/x"><script>')).toBe(
      '<a href="https://itemdb.com.br/x%22%3E%3Cscript%3E">/x&quot;&gt;&lt;script&gt;</a>'
    );
  });

  test('handles missing values', () => {
    expect(pageRefLink(undefined)).toBe('n/a');
    expect(pageRefLink('')).toBe('n/a');
  });
});

describe('submitMailFeedback', () => {
  test('skips instantiating Resend when RESEND_API_KEY is unset', async () => {
    const prevKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await submitMailFeedback({ content: { message: 'hello' } }, '', 'a@b.com', 1, 'feedback');

    expect(resendCtorMock).not.toHaveBeenCalled();

    errSpy.mockRestore();
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
  });
});
