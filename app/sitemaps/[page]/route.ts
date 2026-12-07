import { getServerSideSitemap, getServerSideSitemapIndex } from 'next-sitemap';
import { SITE_URL, bilingualSitemapFields } from '@utils/sitemap';
import { loadSitemapPageCount, loadSitemapPaths } from '@app/sitemaps/loadSitemap';

/**
 * Dynamic sitemaps: `/sitemaps/index.xml` (the index listed in robots.txt) and
 * `/sitemaps/<n>.xml`. `[page]` receives the file name (`index.xml`, `3.xml`); anything that
 * isn't a number is the index. The data is cached in `loadSitemap.ts`; the response also lets
 * Cloudflare and crawlers keep it for an hour.
 */

const HEADERS = {
  'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
};

export async function GET(_request: Request, { params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const pageNum = parseInt(page);

  if (!page || isNaN(pageNum)) {
    const pageCount = await loadSitemapPageCount();
    return getServerSideSitemapIndex(
      [...Array(pageCount)].map((_, i) => `${SITE_URL}/sitemaps/${i}.xml`),
      HEADERS
    );
  }

  const paths = pageNum >= 0 ? await loadSitemapPaths(pageNum) : [];
  if (paths.length === 0) return new Response('Not Found', { status: 404 });

  return getServerSideSitemap(
    paths.flatMap(([path, lastmod]) => bilingualSitemapFields(path, lastmod)),
    HEADERS
  );
}
