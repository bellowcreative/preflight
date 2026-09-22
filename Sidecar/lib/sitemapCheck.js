/**
 * Sitemap lookup.
 * Finds a site's sitemap.xml (trying the standard root location first,
 * then falling back to whatever robots.txt declares via "Sitemap:"
 * directives), follows a sitemap index into its sub-sitemaps if present,
 * and returns the full list of page URLs it declares. Pure static-file
 * fetching — no browser rendering needed, unlike most of the other tools.
 */

const https = require('https');
const http = require('http');

const USER_AGENT = 'Mozilla/5.0 (compatible; PreFlightBot/1.0)';
const MAX_SUB_SITEMAPS = 200;
const MAX_URLS = 5000;

function fetchText(url, timeoutMs = 15000, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    let client;
    try {
      client = url.startsWith('https:') ? https : http;
    } catch {
      reject(new Error('Invalid URL'));
      return;
    }

    const req = client.get(url, { timeout: timeoutMs, headers: { 'User-Agent': USER_AGENT } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
        res.resume();
        try {
          const redirectUrl = new URL(res.headers.location, url).toString();
          resolve(fetchText(redirectUrl, timeoutMs, redirectsLeft - 1));
        } catch (err) {
          reject(err);
        }
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve(data));
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timed out'));
    });
    req.on('error', reject);
  });
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractLocs(xml) {
  // <loc> content is sometimes wrapped in CDATA (e.g. All in One SEO,
  // some Yoast configs) — strip that wrapper before decoding entities.
  return Array.from(xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]*?)(?:\]\]>)?\s*<\/loc>/gi))
    .map((m) => decodeXmlEntities(m[1].trim()))
    .filter(Boolean);
}

function isSitemapIndex(xml) {
  return /<sitemapindex[\s>]/i.test(xml);
}

function looksLikeSitemapXml(xml) {
  return /<urlset[\s>]/i.test(xml) || isSitemapIndex(xml);
}

async function candidateSitemapUrls(origin) {
  const candidates = [`${origin}/sitemap.xml`];
  try {
    const robotsTxt = await fetchText(`${origin}/robots.txt`);
    for (const match of robotsTxt.matchAll(/^\s*sitemap:\s*(\S+)/gim)) {
      const declared = match[1].trim();
      if (!candidates.includes(declared)) candidates.push(declared);
    }
  } catch {
    // No robots.txt, or it failed to fetch — non-fatal, just skip this source.
  }
  return candidates;
}

/**
 * @param {string} originUrl e.g. "https://example.com"
 * @param {{ onProgress: (event: object) => void, isCancelled: () => boolean }} hooks
 */
async function runSitemapCheck(originUrl, hooks) {
  const { onProgress, isCancelled } = hooks;
  const origin = new URL(originUrl).origin;

  onProgress({ type: 'phase', phase: 'locating_sitemap' });
  const candidates = await candidateSitemapUrls(origin);

  let rootXml = null;
  let sitemapUrl = null;
  for (const candidate of candidates) {
    if (isCancelled()) return null;
    try {
      const xml = await fetchText(candidate);
      if (looksLikeSitemapXml(xml)) {
        rootXml = xml;
        sitemapUrl = candidate;
        break;
      }
    } catch {
      // Try the next candidate.
    }
  }

  if (!rootXml) {
    return { found: false, sitemapUrl: null, pageCount: 0, urls: [], truncated: false };
  }

  onProgress({ type: 'phase', phase: 'parsing_sitemap' });

  let urls = [];
  let truncated = false;

  if (isSitemapIndex(rootXml)) {
    const subSitemapUrls = extractLocs(rootXml);
    if (subSitemapUrls.length > MAX_SUB_SITEMAPS) truncated = true;

    for (const subUrl of subSitemapUrls.slice(0, MAX_SUB_SITEMAPS)) {
      if (isCancelled()) return null;
      try {
        const subXml = await fetchText(subUrl);
        urls.push(...extractLocs(subXml));
      } catch {
        // Skip a broken/unreachable sub-sitemap — the rest still count.
      }
      if (urls.length >= MAX_URLS) {
        truncated = true;
        break;
      }
    }
  } else {
    urls = extractLocs(rootXml);
  }

  if (urls.length > MAX_URLS) {
    truncated = true;
    urls = urls.slice(0, MAX_URLS);
  }

  // De-dupe while preserving first-seen order.
  const seen = new Set();
  const uniqueUrls = [];
  for (const u of urls) {
    if (!seen.has(u)) {
      seen.add(u);
      uniqueUrls.push(u);
    }
  }

  return { found: true, sitemapUrl, pageCount: uniqueUrls.length, urls: uniqueUrls, truncated };
}

module.exports = { runSitemapCheck };
