/**
 * Runs both QA checks against a URL: cross-browser screenshots
 * and a broken-link crawl.
 *
 * Usage:
 *   node qa.js https://example.com
 *   node qa.js https://example.com --desktop-only
 *   node qa.js https://example.com --max-pages=100
 *
 * Flags are passed through as-is, so check-browsers.js and
 * crawl-links.js each pick up the ones relevant to them and
 * ignore the rest.
 */

const { spawn } = require('child_process');
const path = require('path');

const url = process.argv[2];
if (!url) {
  console.error('Usage: node qa.js <url> [flags]');
  process.exit(1);
}

const extraArgs = process.argv.slice(3);

function run(scriptName) {
  return new Promise((resolve) => {
    const scriptPath = path.join(__dirname, scriptName);
    const child = spawn('node', [scriptPath, url, ...extraArgs], {
      stdio: 'inherit',
    });
    child.on('close', (code) => resolve(code));
  });
}

(async () => {
  console.log(`\n========== Cross-Browser Screenshot Check ==========\n`);
  const screenshotCode = await run('check-browsers.js');

  console.log(`\n========== Broken Link Crawl ==========\n`);
  const linkCode = await run('crawl-links.js');

  console.log(`\n========== QA Summary ==========`);
  console.log(`Screenshot check: ${screenshotCode === 0 ? 'PASS' : 'FLAGGED'}`);
  console.log(`Link check:       ${linkCode === 0 ? 'PASS' : 'FLAGGED'}`);

  process.exit(screenshotCode !== 0 || linkCode !== 0 ? 1 : 0);
})();
