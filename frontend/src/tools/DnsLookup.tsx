import { useCallback, useEffect, useRef, useState } from 'react';
import { ToolHeaderBar } from '../components/ToolHeaderBar';
import { ToolDescription } from '../components/ToolDescription';
import { ErrorBanner } from '../components/ErrorBanner';
import { ProgressPanel } from '../components/ProgressPanel';
import { useCheckStream } from '../lib/useCheckStream';
import { addHistoryEntry, loadHistory } from '../lib/storage';
import { normalizeHostname } from '../lib/domain';
import type { DNSRecordSet, HistoryEntry, WhoisResult } from '../types';

interface DnsResult {
  records: DNSRecordSet;
  whois: WhoisResult | null;
  whoisUnavailableReason: string | null;
}

type Screen = { kind: 'form' } | { kind: 'results' } | { kind: 'history'; id: string };

function phaseHeadline(phase: string | null): string {
  switch (phase) {
    case 'resolving_dns':
      return 'Resolving DNS records…';
    case 'looking_up_whois':
      return 'Looking up WHOIS…';
    default:
      return 'Running check…';
  }
}

function textReport(domain: string, result: DnsResult): string {
  const lines: string[] = [];
  lines.push(`DNS & WHOIS Report for ${domain}`);
  lines.push(`Generated ${new Date().toLocaleString()}`);
  lines.push('');
  lines.push('=== DNS Records ===');
  lines.push('');
  const r = result.records;
  lines.push(`A:     ${r.a.length ? r.a.join(', ') : '(none)'}`);
  lines.push(`AAAA:  ${r.aaaa.length ? r.aaaa.join(', ') : '(none)'}`);
  lines.push(`CNAME: ${r.cname.length ? r.cname.join(', ') : '(none)'}`);
  lines.push(`MX:    ${r.mx.length ? r.mx.map((m) => `${m.priority} ${m.exchange}`).join(', ') : '(none)'}`);
  lines.push(`NS:    ${r.ns.length ? r.ns.join(', ') : '(none)'}`);
  lines.push(
    `CAA:   ${r.caa.length ? r.caa.map((c) => c.issue ?? c.issuewild ?? c.iodef ?? '(unknown)').join(', ') : '(none)'}`
  );
  lines.push(r.soa ? `SOA:   ${r.soa.nsname} (serial ${r.soa.serial})` : 'SOA:   (none)');
  lines.push('TXT:');
  if (r.txt.length) {
    for (const t of r.txt) lines.push(`  ${t}`);
  } else {
    lines.push('  (none)');
  }
  lines.push('');
  lines.push('=== WHOIS ===');
  lines.push('');
  if (result.whois) {
    lines.push(`Server: ${result.whois.whoisServer}`);
    lines.push('');
    const p = result.whois.parsed;
    if (p.registrar) lines.push(`Registrar: ${p.registrar}`);
    if (p.registrantName) lines.push(`Registrant Name: ${p.registrantName}`);
    if (p.registrantOrganization) lines.push(`Registrant Organization: ${p.registrantOrganization}`);
    if (p.registrantEmail) lines.push(`Registrant Email: ${p.registrantEmail}`);
    if (p.creationDate) lines.push(`Creation Date: ${p.creationDate}`);
    if (p.expirationDate) lines.push(`Expiration Date: ${p.expirationDate}`);
    if (p.updatedDate) lines.push(`Updated Date: ${p.updatedDate}`);
    if (p.nameServers.length) lines.push(`Name Servers: ${p.nameServers.join(', ')}`);
    lines.push('');
    lines.push('--- Raw WHOIS Response ---');
    lines.push(result.whois.rawText);
  } else {
    lines.push(result.whoisUnavailableReason ?? 'WHOIS lookup unavailable for this domain.');
  }
  return lines.join('\n');
}

function downloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function DnsLookup() {
  const [domain, setDomain] = useState('');
  const [screen, setScreen] = useState<Screen>({ kind: 'form' });
  const [result, setResult] = useState<DnsResult | null>(null);
  const [historyEntries, setHistoryEntries] = useState(() => loadHistory<DnsResult>('dns'));
  const resultRef = useRef<DnsResult | null>(null);
  const runDomainRef = useRef('');

  const onEvent = useCallback((event: import('../types').StreamEvent) => {
    if (event.type === 'dns_records' && event.records) {
      resultRef.current = { records: event.records, whois: null, whoisUnavailableReason: null };
      setResult({ ...resultRef.current });
    } else if (event.type === 'whois_result' && event.whoisServer && event.rawText && event.parsed) {
      if (resultRef.current) {
        resultRef.current.whois = { whoisServer: event.whoisServer, rawText: event.rawText, parsed: event.parsed };
        setResult({ ...resultRef.current });
      }
    } else if (event.type === 'whois_unavailable') {
      if (resultRef.current) {
        resultRef.current.whoisUnavailableReason = event.message ?? 'WHOIS lookup unavailable.';
        setResult({ ...resultRef.current });
      }
    }
  }, []);

  const stream = useCheckStream(onEvent);

  const isValid = normalizeHostname(domain) !== null;

  const startRun = () => {
    const hostname = normalizeHostname(domain);
    if (!hostname) return;
    runDomainRef.current = hostname;
    resultRef.current = null;
    setResult(null);
    setScreen({ kind: 'results' });
    stream.start('/api/dns', { domain: hostname });
  };

  const startNewCheck = () => {
    setDomain('');
    setResult(null);
    stream.reset();
    setScreen({ kind: 'form' });
  };

  useEffect(() => {
    if (!stream.completedNormally || !resultRef.current) return;
    const entry: HistoryEntry<DnsResult> = {
      id: crypto.randomUUID(),
      url: runDomainRef.current,
      timestamp: new Date().toISOString(),
      passed: true,
      result: resultRef.current,
    };
    setHistoryEntries(addHistoryEntry('dns', entry));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream.completedNormally]);

  const displayed: { domain: string; result: DnsResult | null } =
    screen.kind === 'history'
      ? (() => {
          const entry = historyEntries.find((e) => e.id === screen.id);
          return { domain: entry?.url ?? '', result: entry?.result ?? null };
        })()
      : { domain: runDomainRef.current || domain, result };

  return (
    <div className="detail">
      <ToolHeaderBar
        title="DNS & WHOIS Lookup"
        entries={historyEntries}
        onSelectEntry={(entry) => setScreen({ kind: 'history', id: entry.id })}
        onNewCheck={startNewCheck}
      />
      <ToolDescription text="Looks up all common DNS record types for a domain and, where available, its WHOIS registration details." />
      <div className="tool-body">
        {screen.kind === 'history' ? (
          displayed.result ? (
            <div className="results-max-width">
              <ResultsHeader domain={displayed.domain} result={displayed.result} />
              <DnsRecordsView records={displayed.result.records} />
              <WhoisView result={displayed.result} />
            </div>
          ) : (
            <p className="text-secondary">This run is no longer available.</p>
          )
        ) : stream.isRunning ? (
          <ProgressPanel headline={phaseHeadline(stream.currentPhase)} logLines={stream.logLines} onCancel={stream.cancel} />
        ) : result ? (
          <div className="results-max-width">
            <ResultsHeader domain={runDomainRef.current} result={result} />
            <DnsRecordsView records={result.records} />
            <WhoisView result={result} />
          </div>
        ) : (
          <div className="form-max-width">
            {stream.errorMessage && <ErrorBanner message={stream.errorMessage} />}
            <label className="field-label">Domain</label>
            <input
              className="text-input"
              placeholder="example.com"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && isValid && startRun()}
            />
            <button className="btn btn-primary full-width" style={{ marginTop: 16 }} disabled={!isValid} onClick={startRun}>
              Run Check
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ResultsHeader({ domain, result }: { domain: string; result: DnsResult }) {
  return (
    <div className="results-header">
      <h2 style={{ margin: 0 }}>{domain}</h2>
      <button className="btn" onClick={() => downloadText(textReport(domain, result), `${domain}-dns-whois.txt`)}>
        Download as .txt…
      </button>
    </div>
  );
}

function DnsRecordsView({ records }: { records: DNSRecordSet }) {
  const row = (label: string, values: string[]) => (
    <div className="dl-row" key={label}>
      <dt className="mono">{label}</dt>
      <dd style={{ margin: 0 }}>{values.length ? values.join(', ') : <span className="text-tertiary">None found</span>}</dd>
    </div>
  );
  return (
    <div style={{ marginBottom: 24 }}>
      <h3 className="section-heading">DNS Records</h3>
      {row('A', records.a)}
      {row('AAAA', records.aaaa)}
      {row('CNAME', records.cname)}
      {row('MX', records.mx.map((m) => `${m.priority} ${m.exchange}`))}
      {row('NS', records.ns)}
      {row('CAA', records.caa.map((c) => c.issue ?? c.issuewild ?? c.iodef ?? '(unknown)'))}
      {row('SOA', records.soa ? [`${records.soa.nsname} (serial ${records.soa.serial})`] : [])}
      <div className="dl-row">
        <dt className="mono">TXT</dt>
        <dd style={{ margin: 0 }}>
          {records.txt.length ? (
            records.txt.map((t, i) => (
              <div key={i} className="mono" style={{ fontSize: 12 }}>
                {t}
              </div>
            ))
          ) : (
            <span className="text-tertiary">None found</span>
          )}
        </dd>
      </div>
    </div>
  );
}

function WhoisView({ result }: { result: DnsResult }) {
  const [showRaw, setShowRaw] = useState(false);
  return (
    <div>
      <h3 className="section-heading">WHOIS</h3>
      {result.whois ? (
        <>
          <div className="dl-row">
            <dt>Registrar</dt>
            <dd style={{ margin: 0 }}>{result.whois.parsed.registrar ?? '—'}</dd>
          </div>
          <div className="dl-row">
            <dt>Registrant</dt>
            <dd style={{ margin: 0 }}>
              {[result.whois.parsed.registrantName, result.whois.parsed.registrantOrganization].filter(Boolean).join(' — ') ||
                '—'}
            </dd>
          </div>
          <div className="dl-row">
            <dt>Registrant Email</dt>
            <dd style={{ margin: 0 }}>{result.whois.parsed.registrantEmail ?? '—'}</dd>
          </div>
          <div className="dl-row">
            <dt>Created</dt>
            <dd style={{ margin: 0 }}>{result.whois.parsed.creationDate ?? '—'}</dd>
          </div>
          <div className="dl-row">
            <dt>Expires</dt>
            <dd style={{ margin: 0 }}>{result.whois.parsed.expirationDate ?? '—'}</dd>
          </div>
          <div className="dl-row">
            <dt>Updated</dt>
            <dd style={{ margin: 0 }}>{result.whois.parsed.updatedDate ?? '—'}</dd>
          </div>
          {result.whois.parsed.nameServers.length > 0 && (
            <div className="dl-row">
              <dt>Name Servers</dt>
              <dd style={{ margin: 0 }}>{result.whois.parsed.nameServers.join(', ')}</dd>
            </div>
          )}
          <details style={{ marginTop: 12 }} open={showRaw} onToggle={(e) => setShowRaw((e.target as HTMLDetailsElement).open)}>
            <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>Raw WHOIS Response</summary>
            <pre className="mono" style={{ fontSize: 11, whiteSpace: 'pre-wrap', marginTop: 8 }}>
              {result.whois.rawText}
            </pre>
          </details>
        </>
      ) : (
        <p className="text-secondary">{result.whoisUnavailableReason ?? 'WHOIS lookup unavailable for this domain.'}</p>
      )}
    </div>
  );
}
