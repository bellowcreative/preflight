/**
 * Cross-browser screenshot check.
 * Loads a URL in Chromium, Firefox, and WebKit (Safari engine), captures a
 * full-page screenshot for each, at desktop/tablet/mobile viewport widths.
 * Same behavior as the original check-browsers.js CLI script, factored out
 * so it can be driven by either the human-readable CLI wrapper or the
 * JSON-emitting sidecar.
 */

const { chromium, firefox, webkit } = require('playwright');
const fs = require('fs');
const path = require('path');

const ENGINES = [
  { name: 'chrome', launcher: chromium },
  { name: 'firefox', launcher: firefox },
  { name: 'safari', launcher: webkit },
];

function buildViewports({ mobileOnly, desktopOnly }) {
  const viewports = [];
  if (!mobileOnly) viewports.push({ label: 'desktop', width: 1440, height: 900 });
  if (!mobileOnly && !desktopOnly) viewports.push({ label: 'tablet', width: 820, height: 1180 });
  if (!desktopOnly) viewports.push({ label: 'mobile', width: 390, height: 844 });
  return viewports;
}

/**
 * @param {string} url
 * @param {{ mobileOnly?: boolean, desktopOnly?: boolean, outDir: string }} opts
 * @param {{
 *   onProgress: (event: object) => void,
 *   registerBrowser: (browser: import('playwright').Browser) => void,
 *   unregisterBrowser: (browser: import('playwright').Browser) => void,
 *   isCancelled: () => boolean,
 * }} hooks
 */
async function runBrowserCheck(url, opts, hooks) {
  const { mobileOnly = false, desktopOnly = false, outDir } = opts;
  const { onProgress, registerBrowser, unregisterBrowser, isCancelled } = hooks;

  const viewports = buildViewports({ mobileOnly, desktopOnly });
  fs.mkdirSync(outDir, { recursive: true });

  const results = [];

  for (const engine of ENGINES) {
    if (isCancelled()) break;

    let browser;
    try {
      browser = await engine.launcher.launch();
    } catch (err) {
      onProgress({ type: 'engine_launch_failed', engine: engine.name, message: err.message });
      continue;
    }
    registerBrowser(browser);

    for (const vp of viewports) {
      if (isCancelled()) break;

      onProgress({ type: 'progress', phase: 'screenshots', engine: engine.name, viewport: vp.label });

      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();

      const label = `${vp.label}-${engine.name}`;
      let status = 'ok';
      let httpStatus = null;

      try {
        const response = await page.goto(url, {
          waitUntil: 'networkidle',
          timeout: 30000,
        });
        httpStatus = response ? response.status() : null;
        if (httpStatus && httpStatus >= 400) status = `http ${httpStatus}`;
      } catch (err) {
        status = `load failed: ${err.message}`;
      }

      // Wait for web fonts to finish loading (avoids fallback-font flash in
      // screenshots). page.evaluate() has no built-in timeout of its own —
      // document.fonts.ready is a browser-native promise that can simply
      // never resolve on some sites, so race it against a hard cap rather
      // than awaiting it directly.
      try {
        await Promise.race([
          page.evaluate(() => document.fonts && document.fonts.ready),
          new Promise((resolve) => setTimeout(resolve, 5000)),
        ]);
      } catch (err) {
        // Non-fatal.
      }

      // Auto-scroll to trigger lazy-loaded images and scroll-in animations.
      // The loop has its own internal time cap (in case scrollHeight keeps
      // growing on a page with infinite scroll or dynamically injected
      // content and never satisfies totalHeight >= scrollHeight), and the
      // whole evaluate() is additionally raced against an outer timeout as
      // defense in depth — evaluate() itself has no timeout option, so
      // without one of these a single stuck page can hang the entire run.
      try {
        await Promise.race([
          page.evaluate(async () => {
            await new Promise((resolve) => {
              let totalHeight = 0;
              const distance = 400;
              const start = Date.now();
              const maxDurationMs = 8000;
              const timer = setInterval(() => {
                const scrollHeight = document.body.scrollHeight;
                window.scrollBy(0, distance);
                totalHeight += distance;
                if (totalHeight >= scrollHeight || Date.now() - start > maxDurationMs) {
                  clearInterval(timer);
                  window.scrollTo(0, 0);
                  resolve();
                }
              }, 150);
            });
          }),
          new Promise((resolve) => setTimeout(resolve, 10000)),
        ]);
        // Let lazy images and CSS/JS entrance animations finish settling.
        await page.waitForTimeout(1500);
      } catch (err) {
        // Non-fatal, continue to screenshot regardless.
      }

      // Wait for every image actually in the DOM to finish loading, rather
      // than guessing with a fixed timeout. Caps at 8s so a genuinely broken
      // image (which will never load) can't hang the run.
      try {
        await page.waitForFunction(
          () => Array.from(document.querySelectorAll('img')).every((img) => img.complete),
          { timeout: 8000 }
        );
      } catch (err) {
        // Timed out - some images still loading or genuinely broken.
        // Continue anyway; the broken-image check below will report them.
      }

      // Detect broken images: present in DOM but failed to load.
      let brokenImages = [];
      try {
        brokenImages = await page.evaluate(() =>
          Array.from(document.querySelectorAll('img'))
            .filter((img) => !img.naturalWidth || img.naturalWidth === 0)
            .map((img) => img.src || img.getAttribute('data-src') || '(no src)')
        );
      } catch (err) {
        // Non-fatal.
      }

      const screenshotPath = path.join(outDir, `${label}.png`);
      try {
        await page.screenshot({ path: screenshotPath, fullPage: true });
      } catch (err) {
        status += ` | screenshot failed: ${err.message}`;
      }

      const result = {
        engine: engine.name,
        viewport: vp.label,
        httpStatus,
        status,
        brokenImages,
        screenshot: screenshotPath,
      };
      results.push(result);
      onProgress({ type: 'screenshot', ...result });

      await context.close();
    }

    await browser.close();
    unregisterBrowser(browser);
  }

  return results;
}

module.exports = { runBrowserCheck, buildViewports, ENGINES };
