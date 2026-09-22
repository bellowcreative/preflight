/**
 * PreFlight web backend.
 *
 * Exposes the same check logic the macOS app's Sidecar uses — imported
 * directly from ../Sidecar/lib, not duplicated — over HTTP as
 * Server-Sent Events, one endpoint per tool. Each stream emits the exact
 * same JSON event vocabulary the Swift app's SidecarEvent already parses
 * (a "type" field per line), so the frontend's event handling is a direct
 * port of the same logic.
 *
 * Cross Browser Check has no route here — it's a pure-frontend iframe
 * preview now, no backend/browser automation involved. Firefox and WebKit
 * are gone from this backend entirely as a result; only Chromium is still
 * needed, for Broken Link Checker, Security Scan, and Tracking Lookup.
 */

const express = require('express');
const cors = require('cors');

const { runLinkCrawl } = require('../Sidecar/lib/linkCrawl');
const { runSecurityCheck } = require('../Sidecar/lib/securityCheck');
const { resolveDnsRecords } = require('../Sidecar/lib/dnsCheck');
const { lookupWhois } = require('../Sidecar/lib/whois');
const { runTrackingCheck } = require('../Sidecar/lib/trackingCheck');
const { runSitemapCheck } = require('../Sidecar/lib/sitemapCheck');

const app = express();
app.use(cors());

const PORT = process.env.PORT || 3001;

/** Starts an SSE response and returns { emit, hooks, markDone }. */
function beginStream(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  let cancelled = false;
  const activeBrowsers = new Set();

  function emit(event) {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }

  req.on('close', () => {
    cancelled = true;
    for (const browser of activeBrowsers) {
      browser.close().catch(() => {});
    }
  });

  const hooks = {
    onProgress: emit,
    registerBrowser: (browser) => activeBrowsers.add(browser),
    unregisterBrowser: (browser) => activeBrowsers.delete(browser),
    isCancelled: () => cancelled,
  };

  return {
    emit,
    hooks,
    isCancelled: () => cancelled,
    end: () => {
      if (!cancelled) res.end();
    },
  };
}

function requireUrl(req, res) {
  const url = req.query.url;
  if (!url || typeof url !== 'string') {
    res.status(400).json({ error: 'Missing required "url" query parameter.' });
    return null;
  }
  return url;
}

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/broken-links', (req, res) => {
  const url = requireUrl(req, res);
  if (!url) return;
  const maxPages = Math.max(1, Math.min(500, parseInt(req.query.maxPages, 10) || 50));

  const { emit, hooks, isCancelled, end } = beginStream(req, res);

  (async () => {
    emit({ type: 'run_start', url, mode: 'links', maxPages });
    try {
      const linkSummary = await runLinkCrawl(url, { maxPages }, hooks);
      if (isCancelled()) return;

      emit({
        type: 'summary',
        links: {
          pagesCrawled: linkSummary.pagesCrawled,
          linksChecked: linkSummary.linksChecked,
          broken: linkSummary.broken.length,
          unverifiable: linkSummary.unverifiable.length,
        },
      });
      emit({ type: 'done', exitCode: linkSummary.broken.length > 0 ? 1 : 0 });
    } catch (err) {
      emit({ type: 'error', message: err.message });
    } finally {
      end();
    }
  })();
});

app.get('/api/security', (req, res) => {
  const url = requireUrl(req, res);
  if (!url) return;

  const { emit, hooks, isCancelled, end } = beginStream(req, res);

  (async () => {
    emit({ type: 'run_start', url, mode: 'security' });
    try {
      const result = await runSecurityCheck(url, hooks);
      if (isCancelled()) return;
      const hardFailure = !result.httpsEnforced || !result.certValid || result.mixedContent.length > 0;
      emit({ type: 'done', exitCode: hardFailure ? 1 : 0 });
    } catch (err) {
      emit({ type: 'error', message: err.message });
    } finally {
      end();
    }
  })();
});

app.get('/api/dns', (req, res) => {
  const domain = req.query.domain;
  if (!domain || typeof domain !== 'string') {
    res.status(400).json({ error: 'Missing required "domain" query parameter.' });
    return;
  }

  const { emit, isCancelled, end } = beginStream(req, res);

  (async () => {
    emit({ type: 'run_start', url: domain, mode: 'dns' });
    try {
      emit({ type: 'phase', phase: 'resolving_dns' });
      const records = await resolveDnsRecords(domain);
      if (isCancelled()) return;
      emit({ type: 'dns_records', records });

      emit({ type: 'phase', phase: 'looking_up_whois' });
      try {
        const whois = await lookupWhois(domain);
        if (whois) emit({ type: 'whois_result', ...whois });
      } catch (err) {
        emit({ type: 'whois_unavailable', message: err.message });
      }
      if (isCancelled()) return;

      emit({ type: 'done', exitCode: 0 });
    } catch (err) {
      emit({ type: 'error', message: err.message });
    } finally {
      end();
    }
  })();
});

app.get('/api/tracking', (req, res) => {
  const url = requireUrl(req, res);
  if (!url) return;

  const { emit, hooks, isCancelled, end } = beginStream(req, res);

  (async () => {
    emit({ type: 'run_start', url, mode: 'tracking' });
    try {
      const result = await runTrackingCheck(url, hooks);
      if (isCancelled()) return;
      emit({ type: 'tracking_result', found: result.found, loadError: result.loadError });
      emit({ type: 'done', exitCode: 0 });
    } catch (err) {
      emit({ type: 'error', message: err.message });
    } finally {
      end();
    }
  })();
});

app.get('/api/sitemap', (req, res) => {
  const url = requireUrl(req, res);
  if (!url) return;

  const { emit, hooks, isCancelled, end } = beginStream(req, res);

  (async () => {
    emit({ type: 'run_start', url, mode: 'sitemap' });
    try {
      const result = await runSitemapCheck(url, hooks);
      if (isCancelled() || !result) return;
      emit({
        type: 'sitemap_result',
        sitemapFound: result.found,
        sitemapUrl: result.sitemapUrl,
        pageCount: result.pageCount,
        urls: result.urls,
        truncated: result.truncated,
      });
      emit({ type: 'done', exitCode: 0 });
    } catch (err) {
      emit({ type: 'error', message: err.message });
    } finally {
      end();
    }
  })();
});

app.listen(PORT, () => {
  console.log(`PreFlight backend listening on port ${PORT}`);
});
