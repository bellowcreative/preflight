/**
 * DNS records + WHOIS lookup for a domain.
 *
 * Usage:
 *   node dns-check.js example.com
 */

const { resolveDnsRecords } = require('./lib/dnsCheck');
const { lookupWhois } = require('./lib/whois');

const domain = process.argv[2];
if (!domain) {
  console.error('Usage: node dns-check.js <domain>');
  process.exit(1);
}

(async () => {
  console.log(`DNS records for ${domain}\n`);
  const records = await resolveDnsRecords(domain);

  console.log(`A:     ${records.a.join(', ') || '(none)'}`);
  console.log(`AAAA:  ${records.aaaa.join(', ') || '(none)'}`);
  console.log(`CNAME: ${records.cname.join(', ') || '(none)'}`);
  console.log(`MX:    ${records.mx.map((m) => `${m.priority} ${m.exchange}`).join(', ') || '(none)'}`);
  console.log(`TXT:   ${records.txt.join(' | ') || '(none)'}`);
  console.log(`NS:    ${records.ns.join(', ') || '(none)'}`);
  console.log(`CAA:   ${records.caa.map((c) => c.issue || c.issuewild || c.iodef).join(', ') || '(none)'}`);
  if (records.soa) {
    console.log(`SOA:   ${records.soa.nsname} (serial ${records.soa.serial})`);
  }

  console.log('\n=== WHOIS ===\n');
  try {
    const whois = await lookupWhois(domain);
    if (whois) {
      console.log(`Server: ${whois.whoisServer}\n`);
      console.log(whois.rawText);
    } else {
      console.log('No WHOIS server found for this TLD.');
    }
  } catch (err) {
    console.log(`WHOIS lookup failed: ${err.message}`);
  }
})();
