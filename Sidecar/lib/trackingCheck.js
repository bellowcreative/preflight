/**
 * Tracking & pixel detection.
 * Renders a URL in a real browser and inspects every network request made
 * during load (catches trackers regardless of whether they were added
 * inline, via Google Tag Manager, via a plugin, etc — string-matching only
 * the initial HTML would miss anything injected asynchronously) for known
 * analytics/ad-pixel patterns. Where possible, extracts the tracker's own
 * ID (GA4 measurement ID, GTM container ID, Meta Pixel ID, etc) so the
 * result is directly actionable, not just "present/absent".
 */

const { chromium } = require('playwright');

const TRACKERS = [
  {
    key: 'ga4',
    name: 'Google Analytics 4',
    matches: (url) => /googletagmanager\.com\/gtag\/js\?id=G-/.test(url) || /google-analytics\.com\/g\/collect/.test(url),
    extractId: (url) => (url.match(/[?&]id=(G-[A-Z0-9]+)/) || url.match(/[?&]tid=(G-[A-Z0-9]+)/) || [])[1] || null,
  },
  {
    key: 'universal_analytics',
    name: 'Google Analytics (Universal Analytics)',
    matches: (url) => /google-analytics\.com\/(analytics|ga)\.js/.test(url),
    extractId: () => null,
  },
  {
    key: 'gtm',
    name: 'Google Tag Manager',
    matches: (url) => /googletagmanager\.com\/(gtm\.js|ns\.html)\?id=GTM-/.test(url),
    extractId: (url) => (url.match(/[?&]id=(GTM-[A-Z0-9]+)/) || [])[1] || null,
  },
  {
    key: 'meta_pixel',
    name: 'Meta / Facebook Pixel',
    matches: (url) => /connect\.facebook\.net\/.*\/fbevents\.js/.test(url) || /facebook\.com\/tr\?/.test(url),
    extractId: (url) => (url.match(/[?&]id=(\d+)/) || [])[1] || null,
  },
  {
    key: 'google_ads',
    name: 'Google Ads Conversion Tracking',
    matches: (url) => /googleadservices\.com/.test(url) || /googletagmanager\.com\/gtag\/js\?id=AW-/.test(url),
    extractId: (url) => (url.match(/[?&]id=(AW-[0-9]+)/) || [])[1] || null,
  },
  {
    key: 'linkedin',
    name: 'LinkedIn Insight Tag',
    matches: (url) => /snap\.licdn\.com\/li\.lms-analytics/.test(url) || /px\.ads\.linkedin\.com/.test(url),
    extractId: (url) => (url.match(/[?&]pid=(\d+)/) || [])[1] || null,
  },
  {
    key: 'tiktok',
    name: 'TikTok Pixel',
    matches: (url) => /analytics\.tiktok\.com/.test(url),
    extractId: (url) => (url.match(/[?&]sdkid=([A-Z0-9]+)/i) || [])[1] || null,
  },
  {
    key: 'pinterest',
    name: 'Pinterest Tag',
    matches: (url) => /ct\.pinterest\.com/.test(url) || /s\.pinimg\.com\/ct\//.test(url),
    extractId: (url) => (url.match(/[?&]tid=(\d+)/) || [])[1] || null,
  },
  {
    key: 'twitter',
    name: 'Twitter / X Pixel',
    matches: (url) => /static\.ads-twitter\.com/.test(url) || /analytics\.twitter\.com/.test(url),
    extractId: () => null,
  },
  {
    key: 'hotjar',
    name: 'Hotjar',
    matches: (url) => /static\.hotjar\.com/.test(url),
    extractId: (url) => (url.match(/\/hotjar-(\d+)\.js/) || [])[1] || null,
  },
  {
    key: 'clarity',
    name: 'Microsoft Clarity',
    matches: (url) => /clarity\.ms\/tag\//.test(url),
    extractId: (url) => (url.match(/\/tag\/([a-z0-9]+)/i) || [])[1] || null,
  },
  {
    key: 'hubspot',
    name: 'HubSpot',
    matches: (url) => /js\.hs-scripts\.com|js\.hubspot\.com|js\.hs-analytics\.net/.test(url),
    extractId: (url) => (url.match(/\/(\d+)\.js/) || [])[1] || null,
  },
  {
    key: 'snapchat',
    name: 'Snapchat Pixel',
    matches: (url) => /sc-static\.net\/scevent/.test(url),
    extractId: () => null,
  },
];

/**
 * @param {string} url
 * @param {{
 *   onProgress: (event: object) => void,
 *   registerBrowser: (browser: import('playwright').Browser) => void,
 *   unregisterBrowser: (browser: import('playwright').Browser) => void,
 *   isCancelled: () => boolean,
 * }} hooks
 */
async function runTrackingCheck(url, hooks) {
  const { onProgress, registerBrowser, unregisterBrowser, isCancelled } = hooks;

  onProgress({ type: 'phase', phase: 'loading_page' });

  const browser = await chromium.launch();
  registerBrowser(browser);
  const page = await browser.newPage();

  const requestUrls = new Set();
  page.on('request', (request) => requestUrls.add(request.url()));

  let loadError = null;
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    // Give tags injected asynchronously (e.g. a pixel fired by GTM after
    // its own script loads) a moment to make their network calls.
    await page.waitForTimeout(2000);
  } catch (err) {
    loadError = err.message;
  }

  await browser.close();
  unregisterBrowser(browser);

  if (isCancelled()) return null;

  onProgress({ type: 'phase', phase: 'analyzing' });

  const urls = Array.from(requestUrls);
  const found = [];
  for (const tracker of TRACKERS) {
    const matchingUrls = urls.filter((u) => tracker.matches(u));
    if (matchingUrls.length > 0) {
      // Prefer whichever matching request actually carries an extractable
      // ID (e.g. the pixel-fire request) over one that doesn't (e.g. just
      // the library script load), rather than always taking the first hit.
      const urlWithId = matchingUrls.find((u) => tracker.extractId(u) !== null);
      const bestUrl = urlWithId || matchingUrls[0];
      found.push({
        key: tracker.key,
        name: tracker.name,
        detectedId: tracker.extractId(bestUrl),
      });
    }
  }

  return { found, loadError };
}

module.exports = { runTrackingCheck, TRACKERS };
