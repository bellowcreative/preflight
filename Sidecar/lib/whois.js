/**
 * Minimal WHOIS client (no npm dependency — WHOIS is a plain-text protocol
 * over TCP port 43). Queries IANA's root WHOIS server to find the
 * authoritative registry server for the domain's TLD, then queries that
 * server; if it in turn refers to a registrar-specific WHOIS server (common
 * for gTLDs like .com/.net), follows that referral once more for the fuller
 * record. Field parsing is best-effort — WHOIS output formats vary widely
 * across registries — so the full raw text is always returned alongside
 * whatever fields could be extracted.
 */

const net = require('net');

function queryWhoisServer(server, query, port = 43, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: server, port });
    let data = '';
    let settled = false;

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => socket.write(query + '\r\n'));
    socket.on('data', (chunk) => { data += chunk.toString('utf8'); });
    socket.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(data);
    });
    socket.on('timeout', () => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(new Error(`WHOIS query to ${server} timed out`));
    });
    socket.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function extractField(text, regex) {
  const match = text.match(regex);
  return match ? match[1].trim() : null;
}

function parseWhoisText(text) {
  const nameServers = Array.from(
    text.matchAll(/^\s*Name Server:\s*(.+)$/gim)
  ).map((m) => m[1].trim());

  return {
    registrar: extractField(text, /^\s*Registrar:\s*(.+)$/im),
    registrantName: extractField(text, /^\s*Registrant Name:\s*(.+)$/im),
    registrantOrganization: extractField(text, /^\s*Registrant Organi[sz]ation:\s*(.+)$/im),
    registrantEmail: extractField(text, /^\s*Registrant Email:\s*(.+)$/im),
    creationDate: extractField(text, /^\s*(?:Creation Date|created(?:\s*on)?):\s*(.+)$/im),
    expirationDate: extractField(text, /^\s*(?:Registry Expiry Date|Registrar Registration Expiration Date|Registrar Expiration Date|Expiration Date|Expiry [Dd]ate|paid-till):\s*(.+)$/im),
    updatedDate: extractField(text, /^\s*(?:Updated Date|last-update|Last Modified):\s*(.+)$/im),
    nameServers: Array.from(new Set(nameServers)),
  };
}

/**
 * @param {string} domain
 * @returns {Promise<{ whoisServer: string, rawText: string, parsed: object } | null>}
 *   null if no WHOIS server could be found for this domain's TLD.
 */
async function lookupWhois(domain) {
  const ianaText = await queryWhoisServer('whois.iana.org', domain);
  const referMatch = ianaText.match(/^refer:\s*(\S+)/im);

  let whoisServer = referMatch ? referMatch[1] : null;
  let text = ianaText;

  if (whoisServer) {
    text = await queryWhoisServer(whoisServer, domain);
  } else {
    // No referral (e.g. unrecognized TLD) — nothing more to query.
    return null;
  }

  // Many gTLD registries (Verisign for .com/.net, etc) hold only a thin
  // record and point to the registrar's own server for the full record.
  const registrarReferMatch = text.match(/^\s*Registrar WHOIS Server:\s*(\S+)$/im);
  if (registrarReferMatch && registrarReferMatch[1] !== whoisServer) {
    try {
      const deeper = await queryWhoisServer(registrarReferMatch[1], domain);
      if (deeper && deeper.trim().length > 0) {
        whoisServer = registrarReferMatch[1];
        text = deeper;
      }
    } catch {
      // Non-fatal — keep the registry-level response we already have.
    }
  }

  return { whoisServer, rawText: text, parsed: parseWhoisText(text) };
}

module.exports = { lookupWhois };
