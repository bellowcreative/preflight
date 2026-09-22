/**
 * Tracking & pixel detection for a URL.
 *
 * Usage:
 *   node tracking-check.js https://example.com
 */

const { runTrackingCheck } = require('./lib/trackingCheck');

const url = process.argv[2];
if (!url) {
  console.error('Usage: node tracking-check.js <url>');
  process.exit(1);
}

const hooks = {
  onProgress: (event) => {
    if (event.type === 'phase') console.log(`  ${event.phase.replace(/_/g, ' ')}…`);
  },
  registerBrowser: () => {},
  unregisterBrowser: () => {},
  isCancelled: () => false,
};

(async () => {
  console.log(`Checking ${url} for tracking scripts...\n`);
  const result = await runTrackingCheck(url, hooks);

  console.log('\n=== Tracking & Pixel Results ===\n');
  if (result.loadError) {
    console.log(`Note: page did not fully load (${result.loadError}) — results may be incomplete.\n`);
  }
  if (!result.found.length) {
    console.log('No tracking or pixel scripts detected.');
  } else {
    for (const tracker of result.found) {
      console.log(`✓ ${tracker.name}${tracker.detectedId ? ` (${tracker.detectedId})` : ''}`);
      if (tracker.likelySource) console.log(`    Likely added via: ${tracker.likelySource}`);
      if (tracker.scriptPath) console.log(`    Script path: ${tracker.scriptPath}`);
    }
  }
})();
