import { describe, expect, test } from 'vitest';
import { UMAMI_BEFORE_SEND_SCRIPT } from '@utils/umamiBeforeSend';

type Payload = { url: string; referrer?: string };

const beforeSend = new Function(`${UMAMI_BEFORE_SEND_SCRIPT}; return beforeSendHandler;`)() as (
  type: string,
  payload: Payload
) => Payload;

const run = (url: string, referrer?: string) => beforeSend('event', { url, referrer });

const SITE = 'https://itemdb.com.br';

describe('umami beforeSendHandler', () => {
  test('drops token and email from login links', () => {
    expect(run(`${SITE}/login?token=abc&email=a%40b.com`).url).toBe(`${SITE}/login`);
    expect(run(`${SITE}/pt/login?token=abc&email=a%40b.com`).url).toBe(`${SITE}/login`);
  });

  test('drops them from the referrer too, relative or absolute', () => {
    expect(run(`${SITE}/`, '/login?token=abc&email=a%40b.com').referrer).toBe('/login');
    expect(run(`${SITE}/`, `${SITE}/login?email=a%40b.com`).referrer).toBe(`${SITE}/login`);
  });

  test('keeps every other param and the hash', () => {
    expect(
      run(`${SITE}/login?redirect=%2Flists&token=abc&email=a%40b.com&utm_source=x#top`).url
    ).toBe(`${SITE}/login?redirect=%2Flists&utm_source=x#top`);
    expect(run(`${SITE}/search?s=token&importToken=1`).url).toBe(
      `${SITE}/search?s=token&importToken=1`
    );
  });

  test('leaves URLs without a query and empty referrers untouched', () => {
    expect(run(`${SITE}/item/negg`, '')).toEqual({ url: `${SITE}/item/negg`, referrer: '' });
    expect(run(`${SITE}/pt/item/negg`).url).toBe(`${SITE}/item/negg`);
  });
});
