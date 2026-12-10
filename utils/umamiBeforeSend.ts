/**
 * Inline script for Umami's `data-before-send`, shared by the App Router and Pages Router layouts.
 *
 * - Login links carry `token` and `email` in the URL: both are dropped from `url` and `referrer`
 *   so they never reach the analytics.
 * - The locale prefix is removed, so a page is counted once for all languages.
 */
export const UMAMI_BEFORE_SEND_SCRIPT = `function beforeSendHandler(type, payload) {
  const dropLoginParams = (value) =>
    value &&
    value.replace(/[?]([^#]*)/, (_, query) => {
      const kept = query.split('&').filter((param) => !/^(token|email)=/i.test(param));
      return kept.length ? '?' + kept.join('&') : '';
    });

  payload.url = dropLoginParams(payload.url);
  payload.referrer = dropLoginParams(payload.referrer);

  const url = payload.url;
  if (['es', 'pt'].includes(url.split('/')[3])) {
    payload.url = url.replace('/pt', '');
  }

  return payload;
}`;
