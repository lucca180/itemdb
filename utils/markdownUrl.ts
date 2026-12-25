const ALLOWED_DOMAINS = [
  'neopets.com',
  'itemdb.com.br',
  'magnetismotimes.com',
  'openneo.net',
  'neomerch.com',
];

/** `decodeURI` that keeps the URL as it is when it has a malformed escape (e.g. `100%`). */
export const decodeMarkdownUrl = (url: string): string => {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
};

/** Links allowed in user-written Markdown: internal paths and http(s) URLs of known sites. */
export const isAllowedMarkdownUrl = (url: string): boolean => {
  // Internal paths (not protocol-relative `//host`).
  if (url.startsWith('/') && !url.startsWith('//')) return true;

  try {
    const { protocol, hostname } = new URL(url);
    // `javascript://neopets.com/...` also has an allowed hostname
    if (protocol !== 'https:' && protocol !== 'http:') return false;

    return ALLOWED_DOMAINS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
};
