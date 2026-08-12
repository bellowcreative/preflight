/**
 * Broken link crawler.
 * Starting from a URL, crawls all same-origin pages (BFS) and checks
 * every link found (internal + external) with an HTTP request.
 * Reports anything 400+, timeouts, or connection failures.
 *
 * Usage:
 *   node crawl-links.js https://example.com
 *   node crawl-links.js https://example.com --max-pages=100
 */

const { runLinkCrawl } = require('./lib/linkCrawl');

const startUrl = process.argv[2];
if (!startUrl) {
  console.error('Usage: node crawl-links.js <url> [--max-pages=50]');
  process.exit(1);
}

const maxPagesArg = process.argv.find((a) => a.startsWith('--max-pages='));
const maxPages = maxPagesArg ? parseInt(maxPagesArg.split('=')[1], 10) : 50;

const hooks = {
  onProgress: (event) => {
    if (event.type === 'crawl_progress') {
      process.stdout.write(`  visited: ${event.url}\n`);
    }
  },
  registerBrowser: () => {},
  unregisterBrowser: () => {},
  isCancelled: () => false,
};

(async () => {
  console.log(`Crawling ${startUrl} (same-origin, max ${maxPages} pages)...\n`);

  const summary = await runLinkCrawl(startUrl, { maxPages }, hooks);

  console.log(`\nChecking ${summary.linksChecked} unique links...\n`);
  console.log('=== Broken Link Report ===\n');
  console.log(`Pages crawled: ${summary.pagesCrawled}`);
  console.log(`Unique links checked: ${summary.linksChecked}`);
  console.log(`Broken: ${summary.broken.length}`);
  console.log(`Unverifiable (social platforms, check manually): ${summary.unverifiable.length}\n`);

  if (summary.broken.length) {
    for (const item of summary.broken) {
      console.log(`✗ ${item.url}`);
      console.log(`  status: ${item.status ?? 'N/A'}  error: ${item.error ?? 'none'}`);
      const foundOn = item.foundOn.slice(0, 3).join(', ');
      const more = item.foundOn.length > 3 ? ` (+${item.foundOn.length - 3} more)` : '';
      console.log(`  found on: ${foundOn}${more}\n`);
    }
  } else {
    console.log('No broken links found.');
  }

  if (summary.unverifiable.length) {
    console.log('\n--- Unverifiable (open manually to confirm) ---\n');
    for (const item of summary.unverifiable) {
      console.log(`? ${item.url}  (status: ${item.status ?? 'N/A'})`);
    }
  }

  process.exit(summary.broken.length ? 1 : 0);
})();
