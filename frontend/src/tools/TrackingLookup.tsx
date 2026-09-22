import { useCallback, useEffect, useRef, useState } from 'react';
import { ToolHeaderBar } from '../components/ToolHeaderBar';
import { ToolDescription } from '../components/ToolDescription';
import { ErrorBanner } from '../components/ErrorBanner';
import { ProgressPanel } from '../components/ProgressPanel';
import { useCheckStream } from '../lib/useCheckStream';
import { addHistoryEntry, loadHistory } from '../lib/storage';
import { normalizeOrigin, normalizeUrl } from '../lib/domain';
import type { HistoryEntry, StreamEvent, TrackingCheckResult } from '../types';

type Screen = { kind: 'form' } | { kind: 'results' } | { kind: 'history'; id: string };

function phaseHeadline(phase: string | null): string {
  switch (phase) {
    case 'loading_page':
      return 'Loading page…';
    case 'analyzing':
      return 'Analyzing network requests…';
    default:
      return 'Running check…';
  }
}

function textReport(origin: string, result: TrackingCheckResult): string {
  const lines: string[] = [];
  lines.push(`Tracking & Pixel Report for ${origin}`);
  lines.push(`Generated ${new Date().toLocaleString()}`);
  lines.push('');
  if (result.loadError) {
    lines.push(`Note: ${result.loadError}`);
    lines.push('');
  }
  if (!result.found.length) {
    lines.push('No tracking pixels or analytics tags were detected.');
    return lines.join('\n');
  }
  for (const t of result.found) {
    lines.push(`${t.name}`);
    if (t.detectedId) lines.push(`  ID: ${t.detectedId}`);
    if (t.likelySource) lines.push(`  Likely added via: ${t.likelySource}`);
    lines.push(`  Script path: ${t.scriptPath ?? '(external — not served from this site)'}`);
    lines.push('');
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

export function TrackingLookup() {
  const [input, setInput] = useState('');
  const [screen, setScreen] = useState<Screen>({ kind: 'form' });
  const [result, setResult] = useState<TrackingCheckResult | null>(null);
  const [historyEntries, setHistoryEntries] = useState(() => loadHistory<TrackingCheckResult>('tracking'));
  const resultRef = useRef<TrackingCheckResult | null>(null);
  const runOriginRef = useRef('');

  const onEvent = useCallback((event: StreamEvent) => {
    if (event.type === 'tracking_result') {
      resultRef.current = { found: event.found ?? [], loadError: event.loadError ?? null };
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
    stream.start('/api/tracking', { url });
  };

  const startNewCheck = () => {
    setInput('');
    setResult(null);
    stream.reset();
    setScreen({ kind: 'form' });
  };

  useEffect(() => {
    if (!stream.completedNormally || !resultRef.current) return;
    const entry: HistoryEntry<TrackingCheckResult> = {
      id: crypto.randomUUID(),
      url: runOriginRef.current,
      timestamp: new Date().toISOString(),
      passed: true,
      result: resultRef.current,
    };
    setHistoryEntries(addHistoryEntry('tracking', entry));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream.completedNormally]);

  const displayed: { origin: string; result: TrackingCheckResult | null } =
    screen.kind === 'history'
      ? (() => {
          const entry = historyEntries.find((e) => e.id === screen.id);
          return { origin: entry?.url ?? '', result: entry?.result ?? null };
        })()
      : { origin: runOriginRef.current || input, result };

  return (
    <div className="detail">
      <ToolHeaderBar
        title="Tracking & Pixel Lookup"
        entries={historyEntries}
        onSelectEntry={(entry) => setScreen({ kind: 'history', id: entry.id })}
        onNewCheck={startNewCheck}
      />
      <ToolDescription text="Detects analytics and advertising pixels running on a page, and where possible, the script path or plugin that likely added them." />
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

function ResultsView({ origin, result }: { origin: string; result: TrackingCheckResult }) {
  return (
    <div className="results-max-width">
      <div className="results-header">
        <h2 style={{ margin: 0 }}>{origin}</h2>
        <button className="btn" onClick={() => downloadText(textReport(origin, result), `${origin.replace(/^https?:\/\//, '')}-tracking.txt`)}>
          Download as .txt…
        </button>
      </div>
      {result.loadError && <ErrorBanner message={result.loadError} />}
      {result.found.length === 0 ? (
        <p className="results-status pass">✓ No tracking pixels or analytics tags detected</p>
      ) : (
        <>
          <p className="results-status flagged">
            {result.found.length} tracker{result.found.length === 1 ? '' : 's'} detected
          </p>
          <div className="tracker-list">
            {result.found.map((t) => (
              <div className="tracker-card" key={t.key}>
                <div className="tracker-card-title">{t.name}</div>
                {t.detectedId && (
                  <div className="dl-row">
                    <dt>ID</dt>
                    <dd className="mono" style={{ margin: 0 }}>
                      {t.detectedId}
                    </dd>
                  </div>
                )}
                {t.likelySource && (
                  <div className="dl-row">
                    <dt>Likely added via</dt>
                    <dd style={{ margin: 0 }}>{t.likelySource}</dd>
                  </div>
                )}
                <div className="dl-row">
                  <dt>Script path</dt>
                  <dd className="mono" style={{ margin: 0, fontSize: 12 }}>
                    {t.scriptPath ?? <span className="text-tertiary">External — not served from this site</span>}
                  </dd>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
