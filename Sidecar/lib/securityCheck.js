/**
 * Security header / SSL check.
 * For a single URL: verifies HTTPS is enforced (http:// redirects to
 * https://), verifies the SSL certificate is valid (not expired or
 * self-signed), checks for the presence of common security response
 * headers, and detects mixed content (http:// subresources loaded on an
 * https:// page) via a real page render.
 */

const http = require('http');
const https = require('https');
const tls = require('tls');
const { chromium } = require('playwright');

function checkHttpsEnforced(httpUrl) {
  return new Promise((resolve) => {
    const req = http.get(httpUrl, { timeout: 10000 }, (res) => {
      const status = res.statusCode;
      const location = res.headers.location;
      res.resume();

      if (status >= 300 && status < 400 && location) {
        try {
          const redirectUrl = new URL(location, httpUrl);
          if (redirectUrl.protocol === 'https:') {
            resolve({ enforced: true, detail: `Redirects to ${redirectUrl.toString()}` });
          } else {
            resolve({ enforced: false, detail: `Redirects to a non-HTTPS URL: ${redirectUrl.toString()}` });
          }
        } catch {
          resolve({ enforced: false, detail: `Redirect location could not be parsed: ${location}` });
        }
      } else if (status >= 200 && status < 300) {
        resolve({ enforced: false, detail: `Served content over plain HTTP (status ${status}) without redirecting to HTTPS` });
      } else {
        resolve({ enforced: false, detail: `Unexpected HTTP status ${status} on the plain-HTTP request` });
      }
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ enforced: true, detail: 'No response on port 80 (timed out) — no plaintext endpoint reachable' });
    });
    req.on('error', (err) => {
      // Connection refused / DNS failure on the plain-HTTP endpoint means no
      // insecure access is possible at all, which counts as enforced.
      resolve({ enforced: true, detail: `No plaintext HTTP endpoint reachable (${err.code || err.message})` });
    });
  });
}

function checkCertificate(hostname, port) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const socket = tls.connect({ host: hostname, port, servername: hostname, timeout: 10000, rejectUnauthorized: false }, () => {
      const cert = socket.getPeerCertificate();
      const authError = socket.authorizationError || null;
      socket.end();

      if (!cert || Object.keys(cert).length === 0) {
        finish({ valid: false, detail: { issuer: null, subject: null, validFrom: null, validTo: null, selfSigned: false, error: 'No certificate presented' } });
        return;
      }

      const now = new Date();
      const validFrom = cert.valid_from ? new Date(cert.valid_from) : null;
      const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
      const selfSigned = !!(cert.issuer && cert.subject && JSON.stringify(cert.issuer) === JSON.stringify(cert.subject));
      const expired = validTo ? now > validTo : false;
      const notYetValid = validFrom ? now < validFrom : false;
      const isValid = socket.authorized && !expired && !notYetValid && !selfSigned;

      finish({
        valid: isValid,
        detail: {
          issuer: cert.issuer ? (cert.issuer.O || cert.issuer.CN || JSON.stringify(cert.issuer)) : null,
          subject: cert.subject ? (cert.subject.CN || JSON.stringify(cert.subject)) : null,
          validFrom: validFrom ? validFrom.toISOString() : null,
          validTo: validTo ? validTo.toISOString() : null,
          selfSigned,
          error: authError || (expired ? 'Certificate has expired' : notYetValid ? 'Certificate is not yet valid' : null),
        },
      });
    });
    socket.on('timeout', () => {
      socket.destroy();
      finish({ valid: false, detail: { issuer: null, subject: null, validFrom: null, validTo: null, selfSigned: false, error: 'Connection timed out' } });
    });
    socket.on('error', (err) => {
      finish({ valid: false, detail: { issuer: null, subject: null, validFrom: null, validTo: null, selfSigned: false, error: err.message } });
    });
  });
}

function fetchHeaders(httpsUrl) {
  return new Promise((resolve, reject) => {
    const req = https.get(httpsUrl, { timeout: 10000, rejectUnauthorized: false }, (res) => {
      res.resume();
      resolve(res.headers);
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timed out fetching response headers'));
    });
    req.on('error', reject);
  });
}

async function detectMixedContent(url, hooks) {
  const browser = await chromium.launch();
  hooks.registerBrowser(browser);
  const page = await browser.newPage();
  const mixedContentUrls = new Set();

  page.on('request', (request) => {
    if (request.frame() === page.mainFrame() && request.isNavigationRequest()) return; // top-level nav, not a subresource
    try {
      if (new URL(request.url()).protocol === 'http:') {
        mixedContentUrls.add(request.url());
      }
    } catch {
      // Non-HTTP(S) scheme (data:, blob:, etc) — not mixed content.
    }
  });

  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
  } catch (err) {
    // Non-fatal — report whatever mixed content we already saw.
  }

  await browser.close();
  hooks.unregisterBrowser(browser);
  return Array.from(mixedContentUrls);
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
async function runSecurityCheck(url, hooks) {
  const { onProgress, registerBrowser, unregisterBrowser, isCancelled } = hooks;

  const inputUrl = new URL(url);
  const httpsUrl = new URL(inputUrl.toString());
  httpsUrl.protocol = 'https:';
  const httpUrl = new URL(inputUrl.toString());
  httpUrl.protocol = 'http:';

  onProgress({ type: 'phase', phase: 'checking_https' });
  const httpsCheck = isCancelled()
    ? { enforced: true, detail: null }
    : await checkHttpsEnforced(httpUrl.toString());

  onProgress({ type: 'phase', phase: 'checking_certificate' });
  const certCheck = isCancelled()
    ? { valid: true, detail: null }
    : await checkCertificate(httpsUrl.hostname, httpsUrl.port || 443);

  onProgress({ type: 'phase', phase: 'checking_headers' });
  let headers = null;
  if (!isCancelled()) {
    try {
      const rawHeaders = await fetchHeaders(httpsUrl.toString());
      headers = {
        contentSecurityPolicy: !!rawHeaders['content-security-policy'],
        xFrameOptions: !!rawHeaders['x-frame-options'],
        xContentTypeOptions: !!rawHeaders['x-content-type-options'],
        strictTransportSecurity: !!rawHeaders['strict-transport-security'],
        referrerPolicy: !!rawHeaders['referrer-policy'],
      };
    } catch (err) {
      headers = null; // couldn't fetch — left null, UI treats as unknown rather than a failure
    }
  }

  onProgress({ type: 'phase', phase: 'checking_mixed_content' });
  const mixedContent = isCancelled() ? [] : await detectMixedContent(httpsUrl.toString(), { registerBrowser, unregisterBrowser });

  const result = {
    httpsEnforced: httpsCheck.enforced,
    httpsDetail: httpsCheck.detail,
    certValid: certCheck.valid,
    certDetail: certCheck.detail,
    mixedContent,
    headers,
  };

  onProgress({ type: 'security_result', ...result });
  return result;
}

module.exports = { runSecurityCheck };
