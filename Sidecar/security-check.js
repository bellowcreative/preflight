/**
 * Security header / SSL check.
 * Verifies HTTPS enforcement, SSL certificate validity, common security
 * headers, and mixed content for a single URL.
 *
 * Usage:
 *   node security-check.js https://example.com
 */

const { runSecurityCheck } = require('./lib/securityCheck');

const url = process.argv[2];
if (!url) {
  console.error('Usage: node security-check.js <url>');
  process.exit(1);
}

const hooks = {
  onProgress: (event) => {
    if (event.type === 'phase') {
      console.log(`  ${event.phase.replace(/_/g, ' ')}…`);
    }
  },
  registerBrowser: () => {},
  unregisterBrowser: () => {},
  isCancelled: () => false,
};

(async () => {
  console.log(`Checking ${url}...\n`);
  const result = await runSecurityCheck(url, hooks);

  console.log('\n=== Security Check Results ===\n');
  console.log(`HTTPS enforced: ${result.httpsEnforced ? 'yes' : 'NO'}${result.httpsDetail ? ` — ${result.httpsDetail}` : ''}`);
  console.log(`Certificate valid: ${result.certValid ? 'yes' : 'NO'}${result.certDetail?.error ? ` — ${result.certDetail.error}` : ''}`);
  console.log(`Mixed content: ${result.mixedContent.length ? `${result.mixedContent.length} resource(s)` : 'none'}`);
  if (result.headers) {
    console.log('Security headers:');
    console.log(`  Content-Security-Policy:   ${result.headers.contentSecurityPolicy ? 'present' : 'missing'}`);
    console.log(`  Strict-Transport-Security: ${result.headers.strictTransportSecurity ? 'present' : 'missing'}`);
    console.log(`  X-Frame-Options:           ${result.headers.xFrameOptions ? 'present' : 'missing'}`);
    console.log(`  X-Content-Type-Options:    ${result.headers.xContentTypeOptions ? 'present' : 'missing'}`);
    console.log(`  Referrer-Policy:           ${result.headers.referrerPolicy ? 'present' : 'missing'}`);
  }

  const hardFailure = !result.httpsEnforced || !result.certValid || result.mixedContent.length > 0;
  process.exit(hardFailure ? 1 : 0);
})();
