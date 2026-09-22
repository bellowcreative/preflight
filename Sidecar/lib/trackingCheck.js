/**
 * Tracking & pixel detection.
 * Renders a URL in a real browser and inspects every network request made
 * during load (catches trackers regardless of whether they were added
 * inline, via Google Tag Manager, via a plugin, etc — string-matching only
 * the initial HTML would miss anything injected asynchronously) for known
 * analytics/ad-pixel patterns. Where possible, extracts the tracker's own
 * ID (GA4 measurement ID, GTM container ID, Meta Pixel ID, etc) so the
 * result is directly actionable, not just "present/absent".
 *
 * Two more signals, both best-effort:
 *  - scriptPath: if the tracker's own script happened to load from the
 *    site's own domain (rare — most trackers load straight from Google's/
 *    Meta's CDN — but some privacy-focused setups proxy/self-host them),
 *    the real file path on the server is genuinely observable and shown.
 *  - likelySource: a curated list of known WordPress plugins that commonly
 *    add each tracker type, detected via their asset paths
 *    (/wp-content/plugins/<slug>/...) or distinctive HTML markers they
 *    leave behind. This is a heuristic, not a guarantee — plenty of sites
 *    add tracking directly in theme code or via GTM, which leaves no such
 *    trace, and non-WordPress sites won't match at all.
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

// Known WordPress plugins that commonly add each tracker type, keyed by
// their real wordpress.org slugs (verified against the plugin directory).
// appliesTo: null means the plugin is a generic code injector that could
// plausibly carry any tracker type.
const PLUGIN_SIGNATURES = [
  {
    name: 'Site Kit by Google',
    slugs: ['google-site-kit'],
    appliesTo: ['ga4', 'universal_analytics', 'gtm', 'google_ads'],
  },
  {
    name: 'MonsterInsights',
    slugs: ['google-analytics-for-wordpress'],
    appliesTo: ['ga4', 'universal_analytics'],
    htmlMarkers: ['monsterinsights'],
  },
  {
    name: 'GTM4WP (Google Tag Manager for WordPress)',
    slugs: ['duracelltomi-google-tag-manager'],
    appliesTo: ['gtm'],
    htmlMarkers: ['gtm4wp'],
  },
  {
    name: 'Meta for WooCommerce',
    slugs: ['facebook-for-woocommerce'],
    appliesTo: ['meta_pixel'],
  },
  {
    name: 'PixelYourSite',
    slugs: ['pixelyoursite'],
    appliesTo: ['meta_pixel', 'ga4', 'universal_analytics', 'pinterest', 'tiktok', 'google_ads'],
    htmlMarkers: ['pixelyoursite'],
  },
  {
    name: 'Pixel Manager for WooCommerce',
    slugs: ['pixel-manager-for-woocommerce', 'woocommerce-google-adwords-conversion-tracking-tag'],
    appliesTo: ['meta_pixel', 'ga4', 'universal_analytics', 'google_ads', 'pinterest', 'tiktok', 'snapchat'],
  },
  {
    name: 'HubSpot',
    slugs: ['leadin'],
    appliesTo: ['hubspot'],
  },
  {
    name: 'WPCode (Insert Headers and Footers)',
    slugs: ['insert-headers-and-footers'],
    appliesTo: null,
  },
];

function findScriptPath(matchingUrls, pageOrigin) {
  const sameOrigin = matchingUrls.find((u) => {
    try {
      return new URL(u).origin === pageOrigin;
    } catch {
      return false;
    }
  });
  if (!sameOrigin) return null;
  try {
    return new URL(sameOrigin).pathname;
  } catch {
    return null;
  }
}

function findLikelySource(trackerKey, allUrls, lowerHtml) {
  for (const sig of PLUGIN_SIGNATURES) {
    if (sig.appliesTo && !sig.appliesTo.includes(trackerKey)) continue;

    const slugMatch = sig.slugs.some((slug) => {
      const needle = `/wp-content/plugins/${slug}/`;
      return allUrls.some((u) => u.includes(needle)) || lowerHtml.includes(needle);
    });
    const markerMatch = sig.htmlMarkers
      ? sig.htmlMarkers.some((marker) => lowerHtml.includes(marker.toLowerCase()))
      : false;

    if (slugMatch || markerMatch) return sig.name;
  }
  return null;
}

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
  let pageOrigin = null;
  let html = '';
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    // Give tags injected asynchronously (e.g. a pixel fired by GTM after
    // its own script loads) a moment to make their network calls.
    await page.waitForTimeout(2000);
    pageOrigin = new URL(page.url()).origin;
    html = await page.content();
  } catch (err) {
    loadError = err.message;
  }

  await browser.close();
  unregisterBrowser(browser);

  if (isCancelled()) return null;

  onProgress({ type: 'phase', phase: 'analyzing' });

  const urls = Array.from(requestUrls);
  const lowerHtml = html.toLowerCase();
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
        scriptPath: pageOrigin ? findScriptPath(matchingUrls, pageOrigin) : null,
        likelySource: findLikelySource(tracker.key, urls, lowerHtml),
      });
    }
  }

  return { found, loadError };
}

module.exports = { runTrackingCheck, TRACKERS, PLUGIN_SIGNATURES };
