/**
 * DNS records lookup. For a hostname, resolves the common record types
 * (A, AAAA, CNAME, MX, TXT, NS, CAA, SOA) via Node's built-in resolver.
 * Each record type is resolved independently — a domain simply not having
 * a given record type (the common case, e.g. no CNAME) is not an error.
 */

const dns = require('dns').promises;

async function resolveOrEmpty(promise) {
  try {
    return await promise;
  } catch {
    return [];
  }
}

/**
 * @param {string} hostname
 * @returns {Promise<{
 *   a: string[], aaaa: string[], cname: string[],
 *   mx: { priority: number, exchange: string }[],
 *   txt: string[], ns: string[],
 *   caa: { critical: number, issue?: string, issuewild?: string, iodef?: string }[],
 *   soa: { nsname: string, hostmaster: string, serial: number, refresh: number, retry: number, expire: number, minttl: number } | null,
 * }>}
 */
async function resolveDnsRecords(hostname) {
  const [a, aaaa, cname, mx, txt, ns, caa, soa] = await Promise.all([
    resolveOrEmpty(dns.resolve4(hostname)),
    resolveOrEmpty(dns.resolve6(hostname)),
    resolveOrEmpty(dns.resolveCname(hostname)),
    resolveOrEmpty(dns.resolveMx(hostname)),
    resolveOrEmpty(dns.resolveTxt(hostname)),
    resolveOrEmpty(dns.resolveNs(hostname)),
    resolveOrEmpty(dns.resolveCaa(hostname)),
    dns.resolveSoa(hostname).catch(() => null),
  ]);

  return {
    a,
    aaaa,
    cname,
    mx: mx.sort((x, y) => x.priority - y.priority),
    txt: txt.map((chunks) => chunks.join('')),
    ns,
    caa,
    soa,
  };
}

module.exports = { resolveDnsRecords };
