import { expect, test } from 'vitest';
import { decodeMarkdownUrl, isAllowedMarkdownUrl } from '@utils/markdownUrl';

test.each([
  '/item/some-item',
  'https://itemdb.com.br/lists',
  'https://neopets.com',
  'https://www.neopets.com/objects.phtml',
  'http://images.neopets.com/a.gif',
  'https://impress.openneo.net/',
])('allows %s', (url) => expect(isAllowedMarkdownUrl(url)).toBe(true));

test.each([
  '',
  '//evil.com',
  'https://evil.com',
  'https://evilneopets.com',
  'https://neopets.com.evil.com',
  'javascript:alert(1)',
  'javascript://neopets.com/%0aalert(1)',
  'data://neopets.com/x',
])('blocks %s', (url) => expect(isAllowedMarkdownUrl(url)).toBe(false));

test('decodes a URL, and keeps a malformed one as it is', () => {
  expect(decodeMarkdownUrl('https://neopets.com/a%20b')).toBe('https://neopets.com/a b');
  expect(decodeMarkdownUrl('https://neopets.com/100%')).toBe('https://neopets.com/100%');
});
