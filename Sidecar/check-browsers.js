/**
 * Cross-browser go-live check.
 * Loads a URL in Chromium, Firefox, and WebKit (Safari engine),
 * captures a full-page screenshot for each, at desktop/tablet/mobile
 * viewport widths.
 *
 * Usage:
 *   node check-browsers.js https://example.com
 *   node check-browsers.js https://example.com --mobile-only
 *   node check-browsers.js https://example.com --desktop-only
 */

const path = require('path');
const { runBrowserCheck } = require('./lib/browserCheck');

const url = process.argv[2];
if (!url) {
  console.error('Usage: node check-browsers.js <url> [--mobile-only|--desktop-only]');
  process.exit(1);
}

const mobileOnly = process.argv.includes('--mobile-only');
const desktopOnly = process.argv.includes('--desktop-only');
const outDir = path.join(__dirname, 'screenshots');

const hooks = {
  onProgress: () => {},
  registerBrowser: () => {},
  unregisterBrowser: () => {},
  isCancelled: () => false,
};

(async () => {
  const results = await runBrowserCheck(url, { mobileOnly, desktopOnly, outDir }, hooks);

  console.log('\n=== Cross-Browser Check Results ===\n');
  for (const r of results) {
    console.log(`${r.viewport.padEnd(8)} ${r.engine.padEnd(8)} status: ${r.status}`);
    if (r.brokenImages.length) {
      console.log(`  broken images (${r.brokenImages.length}):`);
      r.brokenImages.slice(0, 5).forEach((src) => console.log(`    - ${src}`));
    }
    console.log(`  screenshot: ${r.screenshot}\n`);
  }

  const failed = results.filter((r) => r.status !== 'ok' || r.brokenImages.length > 0);
  if (failed.length) {
    console.log(`${failed.length} check(s) flagged. Review screenshots above.`);
    process.exit(1);
  } else {
    console.log('All browsers loaded cleanly.');
  }
})();
