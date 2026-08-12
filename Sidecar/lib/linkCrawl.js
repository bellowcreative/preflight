/**
 * Broken link crawler.
 * Starting from a URL, crawls all same-origin pages (BFS) and checks every
 * link found (internal + external) with an HTTP request. Reports anything
 * 400+, timeouts, or connection failures. Same behavior as the original
 * crawl-links.js CLI script, factored out so it can be driven by either the
 * human-readable CLI wrapper or the JSON-emitting sidecar.
 */

const { chromium } = require('playwright');

// Domains known to block automated/non-browser requests even with a normal
// User-Agent (bot detection, login walls, etc). Links here are checked but
// reported separately as "unverifiable" rather than broken, since a 400/403
// from these doesn't reliably mean the link is dead.
const UNVERIFIABLE_DOMAINS = [
  'facebook.com',
  'instagram.com',
  'linkedin.com',
  'threads.net',
  'twitter.com',
  'x.com',
];

function isUnverifiable(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return UNVERIFIABLE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function normalize(href, base) {
  try {
    const u = new URL(href, base);
    u.hash = '';
    // strip trailing slash for de-dup consistency, keep root as-is
    if (u.pathname !== '/' && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.toString();
  } catch {
    return null;
  }
}

async function checkLink(context, url) {
  try {
    const response = await context.get(url, { timeout: 15000, maxRedirects: 5 });
    return { status: response.status(), error: null };
  } catch (err) {
    return { status: null, error: err.message };
  }
}

/**
 * @param {string} startUrl
 * @param {{ maxPages?: number }} opts
 * @param {{
 *   onProgress: (event: object) => void,
 *   registerBrowser: (browser: import('playwright').Browser) => void,
 *   unregisterBrowser: (browser: import('playwright').Browser) => void,
 *   isCancelled: () => boolean,
 * }} hooks
 */
async function runLinkCrawl(startUrl, opts, hooks) {
  const { maxPages = 50 } = opts;
  const { onProgress, registerBrowser, unregisterBrowser, isCancelled } = hooks;

  const startOrigin = new URL(startUrl).origin;

  const visitedPages = new Set();
  const queue = [startUrl];
  const linkChecked = new Map(); // url -> { status, error, foundOn: Set }

  const browser = await chromium.launch();
  registerBrowser(browser);
  const page = await browser.newPage();
  const requestContext = await browser
    .newContext({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    })
    .then((c) => c.request);

  onProgress({ type: 'phase', phase: 'crawling', maxPages });

  while (queue.length && visitedPages.size < maxPages) {
    if (isCancelled()) break;

    const currentUrl = queue.shift();
    const normalized = normalize(currentUrl, startUrl);
    if (!normalized || visitedPages.has(normalized)) continue;
    visitedPages.add(normalized);

    onProgress({
      type: 'crawl_progress',
      url: normalized,
      visited: visitedPages.size,
      queued: queue.length,
      maxPages,
    });

    let links = [];
    try {
      const response = await page.goto(currentUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 20000,
      });
      if (!response || response.status() >= 400) {
        if (!linkChecked.has(normalized)) {
          linkChecked.set(normalized, {
            status: response ? response.status() : null,
            error: response ? null : 'no response',
            foundOn: new Set(['(start / internal nav)']),
          });
        }
        continue;
      }

      links = await page.evaluate(() =>
        Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'))
      );
    } catch (err) {
      linkChecked.set(normalized, {
        status: null,
        error: err.message,
        foundOn: new Set(['(navigation)']),
      });
      continue;
    }

    for (const href of links) {
      if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
        continue;
      }
      const resolved = normalize(href, currentUrl);
      if (!resolved) continue;

      if (!linkChecked.has(resolved)) {
        linkChecked.set(resolved, { status: undefined, error: undefined, foundOn: new Set() });
      }
      linkChecked.get(resolved).foundOn.add(currentUrl);

      // Queue same-origin pages for crawling too.
      if (resolved.startsWith(startOrigin) && !visitedPages.has(resolved) && !queue.includes(resolved)) {
        queue.push(resolved);
      }
    }
  }

  if (isCancelled()) {
    await browser.close();
    unregisterBrowser(browser);
    return null;
  }

  onProgress({ type: 'phase', phase: 'checking_links', total: linkChecked.size });

  const entries = Array.from(linkChecked.entries());
  const concurrency = 8;
  let index = 0;
  let checked = 0;

  async function worker() {
    while (index < entries.length) {
      if (isCancelled()) return;
      const i = index++;
      const [url, data] = entries[i];
      if (data.status !== undefined) {
        checked++;
        continue; // already set (failed page load case)
      }
      const result = await checkLink(requestContext, url);
      data.status = result.status;
      data.error = result.error;
      checked++;
      onProgress({ type: 'link_check_progress', checked, total: entries.length, url });
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));

  await browser.close();
  unregisterBrowser(browser);

  if (isCancelled()) return null;

  const broken = entries.filter(([url, data]) => {
    if (isUnverifiable(url)) return false;
    if (data.error) return true;
    if (data.status === null || data.status === undefined) return true;
    return data.status >= 400;
  });

  const unverifiable = entries.filter(([url, data]) => {
    if (!isUnverifiable(url)) return false;
    if (data.error) return true;
    if (data.status === null || data.status === undefined) return true;
    return data.status >= 400;
  });

  for (const [url, data] of broken) {
    onProgress({
      type: 'broken_link',
      url,
      status: data.status ?? null,
      error: data.error ?? null,
      foundOn: Array.from(data.foundOn),
    });
  }

  for (const [url, data] of unverifiable) {
    onProgress({
      type: 'unverifiable_link',
      url,
      status: data.status ?? null,
      error: data.error ?? null,
      foundOn: Array.from(data.foundOn),
    });
  }

  return {
    pagesCrawled: visitedPages.size,
    linksChecked: linkChecked.size,
    broken: broken.map(([url, data]) => ({ url, status: data.status ?? null, error: data.error ?? null, foundOn: Array.from(data.foundOn) })),
    unverifiable: unverifiable.map(([url, data]) => ({ url, status: data.status ?? null, error: data.error ?? null, foundOn: Array.from(data.foundOn) })),
  };
}

module.exports = { runLinkCrawl, isUnverifiable, normalize, UNVERIFIABLE_DOMAINS };
