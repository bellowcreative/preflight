/**
 * JSON sidecar entrypoint used by the PreFlight app.
 *
 * Runs one of three checks — screenshots, link crawl, or security — and
 * emits newline-delimited JSON progress events on stdout instead of
 * human-readable text, so a driving process (the SwiftUI app) can render
 * live progress reliably. Each run is single-purpose; there is no combined
 * "both" mode — the app's four tools each invoke exactly one mode.
 *
 * Usage:
 *   node run.js <url> --mode=screenshots --out-dir=<path> [--desktop-only] [--mobile-only]
 *   node run.js <url> --mode=links --max-pages=50
 *   node run.js <url> --mode=security
 *
 * Every line on stdout is a single JSON object with a "type" field. See
 * emit() call sites below for the full event vocabulary. SIGTERM/SIGINT
 * (used by the app's Cancel button) trigger a graceful shutdown: any open
 * browsers are closed immediately (which unblocks in-flight operations),
 * a {"type":"cancelled"} event is emitted, and the process exits with 130.
 */

const { runBrowserCheck } = require('./lib/browserCheck');
const { runLinkCrawl } = require('./lib/linkCrawl');
const { runSecurityCheck } = require('./lib/securityCheck');
const { resolveDnsRecords } = require('./lib/dnsCheck');
const { lookupWhois } = require('./lib/whois');
const { runTrackingCheck } = require('./lib/trackingCheck');
const { runSitemapCheck } = require('./lib/sitemapCheck');

function emit(event) {
  process.stdout.write(JSON.stringify(event) + '\n');
}

function parseArgs(argv) {
  const url = argv[2];
  const modeArg = argv.find((a) => a.startsWith('--mode='));
  const outDirArg = argv.find((a) => a.startsWith('--out-dir='));
  const maxPagesArg = argv.find((a) => a.startsWith('--max-pages='));

  return {
    url,
    mode: modeArg ? modeArg.split('=')[1] : null,
    desktopOnly: argv.includes('--desktop-only'),
    mobileOnly: argv.includes('--mobile-only'),
    maxPages: maxPagesArg ? parseInt(maxPagesArg.split('=')[1], 10) : 50,
    outDir: outDirArg ? outDirArg.split('=')[1] : null,
  };
}

const args = parseArgs(process.argv);
const VALID_MODES = ['screenshots', 'links', 'security', 'dns', 'tracking', 'sitemap'];

if (!args.url) {
  emit({ type: 'error', message: 'Usage: node run.js <url> --mode=screenshots|links|security|dns [flags]' });
  process.exit(1);
}
if (!VALID_MODES.includes(args.mode)) {
  emit({ type: 'error', message: `Unknown mode "${args.mode}", expected one of: ${VALID_MODES.join(', ')}` });
  process.exit(1);
}
if (args.mode === 'screenshots' && !args.outDir) {
  emit({ type: 'error', message: '--out-dir is required for --mode=screenshots' });
  process.exit(1);
}

let cancelled = false;
let shuttingDown = false;
const activeBrowsers = new Set();

const hooks = {
  onProgress: emit,
  registerBrowser: (browser) => activeBrowsers.add(browser),
  unregisterBrowser: (browser) => activeBrowsers.delete(browser),
  isCancelled: () => cancelled,
};

async function handleCancel() {
  if (shuttingDown) return;
  shuttingDown = true;
  cancelled = true;
  emit({ type: 'cancelling' });
  await Promise.allSettled(Array.from(activeBrowsers).map((b) => b.close().catch(() => {})));
  emit({ type: 'cancelled' });
  process.exit(130);
}

process.on('SIGTERM', handleCancel);
process.on('SIGINT', handleCancel);

(async () => {
  emit({
    type: 'run_start',
    url: args.url,
    mode: args.mode,
    desktopOnly: args.desktopOnly,
    mobileOnly: args.mobileOnly,
    maxPages: args.maxPages,
  });

  try {
    if (args.mode === 'screenshots') {
      const screenshots = await runBrowserCheck(
        args.url,
        { mobileOnly: args.mobileOnly, desktopOnly: args.desktopOnly, outDir: args.outDir },
        hooks
      );
      if (cancelled) return; // handleCancel() owns the exit in this case

      const flagged = screenshots.filter((r) => r.status !== 'ok' || r.brokenImages.length > 0).length;
      emit({ type: 'summary', screenshots: { total: screenshots.length, flagged } });
      const exitCode = flagged > 0 ? 1 : 0;
      emit({ type: 'done', exitCode });
      process.exit(exitCode);
    }

    if (args.mode === 'links') {
      const linkSummary = await runLinkCrawl(args.url, { maxPages: args.maxPages }, hooks);
      if (cancelled) return;

      emit({
        type: 'summary',
        links: {
          pagesCrawled: linkSummary.pagesCrawled,
          linksChecked: linkSummary.linksChecked,
          broken: linkSummary.broken.length,
          unverifiable: linkSummary.unverifiable.length,
        },
      });
      const exitCode = linkSummary.broken.length > 0 ? 1 : 0;
      emit({ type: 'done', exitCode });
      process.exit(exitCode);
    }

    if (args.mode === 'security') {
      const result = await runSecurityCheck(args.url, hooks);
      if (cancelled) return;

      const exitCode = !result.httpsEnforced || !result.certValid || result.mixedContent.length > 0 ? 1 : 0;
      emit({ type: 'done', exitCode });
      process.exit(exitCode);
    }

    if (args.mode === 'dns') {
      emit({ type: 'phase', phase: 'resolving_dns' });
      const records = await resolveDnsRecords(args.url);
      if (cancelled) return;
      emit({ type: 'dns_records', records });

      emit({ type: 'phase', phase: 'looking_up_whois' });
      try {
        const whois = await lookupWhois(args.url);
        if (whois) {
          emit({ type: 'whois_result', ...whois });
        }
      } catch (err) {
        // WHOIS is a bonus, best-effort lookup — a failure here (timeout,
        // unsupported TLD, server down) shouldn't fail the whole check.
        emit({ type: 'whois_unavailable', message: err.message });
      }
      if (cancelled) return;

      emit({ type: 'done', exitCode: 0 });
      process.exit(0);
    }

    if (args.mode === 'tracking') {
      const result = await runTrackingCheck(args.url, hooks);
      if (cancelled) return;

      emit({ type: 'tracking_result', found: result.found, loadError: result.loadError });
      emit({ type: 'done', exitCode: 0 });
      process.exit(0);
    }

    if (args.mode === 'sitemap') {
      const result = await runSitemapCheck(args.url, hooks);
      if (cancelled) return;

      emit({
        type: 'sitemap_result',
        sitemapFound: result.found,
        sitemapUrl: result.sitemapUrl,
        pageCount: result.pageCount,
        urls: result.urls,
        truncated: result.truncated,
      });
      emit({ type: 'done', exitCode: 0 });
      process.exit(0);
    }
  } catch (err) {
    emit({ type: 'error', message: err.message });
    process.exit(1);
  }
})();
