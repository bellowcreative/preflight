import { useCallback, useEffect, useRef, useState } from 'react';
import { ToolHeaderBar } from '../components/ToolHeaderBar';
import { ToolDescription } from '../components/ToolDescription';
import { ErrorBanner } from '../components/ErrorBanner';
import { ProgressPanel } from '../components/ProgressPanel';
import { useCheckStream } from '../lib/useCheckStream';
import { addHistoryEntry, loadHistory } from '../lib/storage';
import { normalizeOrigin, normalizeUrl } from '../lib/domain';
import type { HistoryEntry, SecurityCheckResult, StreamEvent } from '../types';

type Screen = { kind: 'form' } | { kind: 'results' } | { kind: 'history'; id: string };

function phaseHeadline(phase: string | null): string {
  switch (phase) {
    case 'checking_https':
      return 'Checking HTTPS enforcement…';
    case 'checking_certificate':
      return 'Checking TLS certificate…';
    case 'checking_headers':
      return 'Checking security headers…';
    case 'checking_mixed_content':
      return 'Checking for mixed content…';
    default:
      return 'Running check…';
  }
}

function isPassing(result: SecurityCheckResult): boolean {
  return result.httpsEnforced && result.certValid && result.mixedContent.length === 0;
}

function textReport(origin: string, result: SecurityCheckResult): string {
  const lines: string[] = [];
  lines.push(`Security & SSL Report for ${origin}`);
  lines.push(`Generated ${new Date().toLocaleString()}`);
  lines.push('');
  lines.push(`HTTPS Enforced: ${result.httpsEnforced ? 'Yes' : 'No'}`);
  if (result.httpsDetail) lines.push(`  ${result.httpsDetail}`);
  lines.push(`Certificate Valid: ${result.certValid ? 'Yes' : 'No'}`);
  if (result.certDetail) {
    lines.push(`  Issuer: ${result.certDetail.issuer ?? '—'}`);
    lines.push(`  Subject: ${result.certDetail.subject ?? '—'}`);
    lines.push(`  Valid From: ${result.certDetail.validFrom ?? '—'}`);
    lines.push(`  Valid To: ${result.certDetail.validTo ?? '—'}`);
    lines.push(`  Self-Signed: ${result.certDetail.selfSigned ? 'Yes' : 'No'}`);
    if (result.certDetail.error) lines.push(`  Error: ${result.certDetail.error}`);
  }
  lines.push('');
  lines.push('Security Headers:');
  if (result.headers) {
    lines.push(`  Content-Security-Policy: ${result.headers.contentSecurityPolicy ? 'Present' : 'Missing'}`);
    lines.push(`  X-Frame-Options: ${result.headers.xFrameOptions ? 'Present' : 'Missing'}`);
    lines.push(`  X-Content-Type-Options: ${result.headers.xContentTypeOptions ? 'Present' : 'Missing'}`);
    lines.push(`  Strict-Transport-Security: ${result.headers.strictTransportSecurity ? 'Present' : 'Missing'}`);
    lines.push(`  Referrer-Policy: ${result.headers.referrerPolicy ? 'Present' : 'Missing'}`);
  } else {
    lines.push('  (unavailable)');
  }
  lines.push('');
  lines.push('Mixed Content:');
  if (result.mixedContent.length) {
    for (const url of result.mixedContent) lines.push(`  ${url}`);
  } else {
    lines.push('  None found');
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

export function SecurityScan() {
  const [input, setInput] = useState('');
  const [screen, setScreen] = useState<Screen>({ kind: 'form' });
  const [result, setResult] = useState<SecurityCheckResult | null>(null);
  const [historyEntries, setHistoryEntries] = useState(() => loadHistory<SecurityCheckResult>('security'));
  const resultRef = useRef<SecurityCheckResult | null>(null);
  const runOriginRef = useRef('');

  const onEvent = useCallback((event: StreamEvent) => {
    if (event.type === 'security_result') {
      resultRef.current = {
        httpsEnforced: !!event.httpsEnforced,
        httpsDetail: event.httpsDetail ?? null,
        certValid: !!event.certValid,
        certDetail: event.certDetail ?? null,
        mixedContent: event.mixedContent ?? [],
        headers: event.headers ?? null,
      };
      setResult({ ...resultRef.current });
    }
  }, []);

  const stream = useCheckStream(onEvent);
  const isValid = normalizeUrl(input) !== null;

  const startRun = () => {
    const url = normalizeUrl(input);
    const origin = normalizeOrigin(input);
    if (!url || !origin) return;
    runOriginRef.current = origin;
    resultRef.current = null;
    setResult(null);
    setScreen({ kind: 'results' });
    stream.start('/api/security', { url });
  };

  const startNewCheck = () => {
    setInput('');
    setResult(null);
    stream.reset();
    setScreen({ kind: 'form' });
  };

  useEffect(() => {
    if (!stream.completedNormally || !resultRef.current) return;
    const entry: HistoryEntry<SecurityCheckResult> = {
      id: crypto.randomUUID(),
      url: runOriginRef.current,
      timestamp: new Date().toISOString(),
      passed: isPassing(resultRef.current),
      result: resultRef.current,
    };
    setHistoryEntries(addHistoryEntry('security', entry));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream.completedNormally]);

  const displayed: { origin: string; result: SecurityCheckResult | null } =
    screen.kind === 'history'
      ? (() => {
          const entry = historyEntries.find((e) => e.id === screen.id);
          return { origin: entry?.url ?? '', result: entry?.result ?? null };
        })()
      : { origin: runOriginRef.current || input, result };

  return (
    <div className="detail">
      <ToolHeaderBar
        title="Security & SSL Scan"
        entries={historyEntries}
        onSelectEntry={(entry) => setScreen({ kind: 'history', id: entry.id })}
        onNewCheck={startNewCheck}
      />
      <ToolDescription text="Checks HTTPS enforcement, TLS certificate validity, common security headers, and mixed-content issues." />
      <div className="tool-body">
        {screen.kind === 'history' ? (
          displayed.result ? (
            <ResultsView origin={displayed.origin} result={displayed.result} />
          ) : (
            <p className="text-secondary">This run is no longer available.</p>
          )
        ) : stream.isRunning ? (
          <ProgressPanel headline={phaseHeadline(stream.currentPhase)} logLines={stream.logLines} onCancel={stream.cancel} />
        ) : result ? (
          <ResultsView origin={runOriginRef.current} result={result} />
        ) : (
          <div className="form-max-width">
            {stream.errorMessage && <ErrorBanner message={stream.errorMessage} />}
            <label className="field-label">Website URL</label>
            <input
              className="text-input"
              placeholder="example.com"
              value={input}
              onChange={(e) => setInput(e.target.value)}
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

function CheckRow({ label, pass, detail }: { label: string; pass: boolean; detail?: string | null }) {
  return (
    <div className="dl-row">
      <dt>{label}</dt>
      <dd style={{ margin: 0 }}>
        <span style={{ color: pass ? 'var(--green)' : 'var(--red)' }}>{pass ? 'Pass' : 'Fail'}</span>
        {detail && <span className="text-secondary"> — {detail}</span>}
      </dd>
    </div>
  );
}

function ResultsView({ origin, result }: { origin: string; result: SecurityCheckResult }) {
  const passing = isPassing(result);
  return (
    <div className="results-max-width">
      <div className="results-header">
        <h2 style={{ margin: 0 }}>{origin}</h2>
        <button className="btn" onClick={() => downloadText(textReport(origin, result), `${origin.replace(/^https?:\/\//, '')}-security.txt`)}>
          Download as .txt…
        </button>
      </div>
      <p className={`results-status ${passing ? 'pass' : 'flagged'}`}>{passing ? '✓ No critical issues found' : '⚠ Issues found'}</p>

      <h3 className="section-heading" style={{ marginTop: 24 }}>
        Transport Security
      </h3>
      <CheckRow label="HTTPS Enforced" pass={result.httpsEnforced} detail={result.httpsDetail} />
      <CheckRow
        label="Certificate Valid"
        pass={result.certValid}
        detail={result.certDetail?.error ?? (result.certDetail ? `${result.certDetail.issuer} — expires ${result.certDetail.validTo}` : undefined)}
      />
      <CheckRow label="No Mixed Content" pass={result.mixedContent.length === 0} detail={result.mixedContent.length ? `${result.mixedContent.length} insecure resource(s)` : undefined} />

      {result.mixedContent.length > 0 && (
        <ul style={{ marginTop: 8 }}>
          {result.mixedContent.map((url) => (
            <li key={url} className="mono" style={{ fontSize: 12 }}>
              {url}
            </li>
          ))}
        </ul>
      )}

      <h3 className="section-heading" style={{ marginTop: 24 }}>
        Security Headers
      </h3>
      {result.headers ? (
        <>
          <CheckRow label="Content-Security-Policy" pass={result.headers.contentSecurityPolicy} />
          <CheckRow label="X-Frame-Options" pass={result.headers.xFrameOptions} />
          <CheckRow label="X-Content-Type-Options" pass={result.headers.xContentTypeOptions} />
          <CheckRow label="Strict-Transport-Security" pass={result.headers.strictTransportSecurity} />
          <CheckRow label="Referrer-Policy" pass={result.headers.referrerPolicy} />
        </>
      ) : (
        <p className="text-tertiary">Header information unavailable.</p>
      )}
    </div>
  );
}
