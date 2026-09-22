/**
 * Sitemap lookup for a domain.
 *
 * Usage:
 *   node sitemap-check.js https://example.com
 */

const { runSitemapCheck } = require('./lib/sitemapCheck');

const url = process.argv[2];
if (!url) {
  console.error('Usage: node sitemap-check.js <url>');
  process.exit(1);
}

const hooks = {
  onProgress: (event) => {
    if (event.type === 'phase') console.log(`  ${event.phase.replace(/_/g, ' ')}…`);
  },
  isCancelled: () => false,
};

(async () => {
  console.log(`Looking up sitemap for ${url}...\n`);
  const result = await runSitemapCheck(url, hooks);

  if (!result.found) {
    console.log('No sitemap found at /sitemap.xml or via robots.txt.');
    return;
  }

  console.log(`Sitemap: ${result.sitemapUrl}`);
  console.log(`Pages found: ${result.pageCount}${result.truncated ? ' (truncated — very large sitemap)' : ''}\n`);
  for (const pageUrl of result.urls) {
    console.log(pageUrl);
  }
})();
