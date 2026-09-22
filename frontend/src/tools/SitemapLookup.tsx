import { useCallback, useEffect, useRef, useState } from 'react';
import { ToolHeaderBar } from '../components/ToolHeaderBar';
import { ToolDescription } from '../components/ToolDescription';
import { ErrorBanner } from '../components/ErrorBanner';
import { ProgressPanel } from '../components/ProgressPanel';
import { useCheckStream } from '../lib/useCheckStream';
import { addHistoryEntry, loadHistory } from '../lib/storage';
import { normalizeOrigin, normalizeUrl } from '../lib/domain';
import type { HistoryEntry, SitemapCheckResult, StreamEvent } from '../types';

type Screen = { kind: 'form' } | { kind: 'results' } | { kind: 'history'; id: string };

function phaseHeadline(phase: string | null): string {
  switch (phase) {
    case 'locating_sitemap':
      return 'Locating sitemap…';
    case 'parsing_sitemap':
      return 'Parsing sitemap…';
    default:
      return 'Running check…';
  }
}

function displayHost(origin: string): string {
  return origin.replace(/^https?:\/\//, '');
}

function textReport(origin: string, result: SitemapCheckResult): string {
  const lines: string[] = [];
  lines.push(`Sitemap Report for ${origin}`);
  lines.push(`Generated ${new Date().toLocaleString()}`);
  lines.push('');
  if (!result.sitemapFound) {
    lines.push('No sitemap was found for this site.');
    return lines.join('\n');
  }
  lines.push(`Sitemap URL: ${result.sitemapUrl}`);
  lines.push(`Pages found: ${result.pageCount}${result.truncated ? ' (truncated)' : ''}`);
  lines.push('');
  for (const url of result.urls) lines.push(url);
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

export function SitemapLookup() {
  const [input, setInput] = useState('');
  const [screen, setScreen] = useState<Screen>({ kind: 'form' });
  const [result, setResult] = useState<SitemapCheckResult | null>(null);
  const [historyEntries, setHistoryEntries] = useState(() => loadHistory<SitemapCheckResult>('sitemap'));
  const resultRef = useRef<SitemapCheckResult | null>(null);
  const runOriginRef = useRef('');

  const onEvent = useCallback((event: StreamEvent) => {
    if (event.type === 'sitemap_result') {
      resultRef.current = {
        sitemapFound: !!event.sitemapFound,
        sitemapUrl: event.sitemapUrl ?? null,
        pageCount: event.pageCount ?? 0,
        urls: event.urls ?? [],
        truncated: !!event.truncated,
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
    stream.start('/api/sitemap', { url });
  };

  const startNewCheck = () => {
    setInput('');
    setResult(null);
    stream.reset();
    setScreen({ kind: 'form' });
  };

  useEffect(() => {
    if (!stream.completedNormally || !resultRef.current) return;
    const entry: HistoryEntry<SitemapCheckResult> = {
      id: crypto.randomUUID(),
      url: runOriginRef.current,
      timestamp: new Date().toISOString(),
      passed: resultRef.current.sitemapFound,
      result: resultRef.current,
    };
    setHistoryEntries(addHistoryEntry('sitemap', entry));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream.completedNormally]);

  const displayed: { origin: string; result: SitemapCheckResult | null } =
    screen.kind === 'history'
      ? (() => {
          const entry = historyEntries.find((e) => e.id === screen.id);
          return { origin: entry?.url ?? '', result: entry?.result ?? null };
        })()
      : { origin: runOriginRef.current || input, result };

  return (
    <div className="detail">
      <ToolHeaderBar
        title="Sitemap Lookup"
        entries={historyEntries}
        onSelectEntry={(entry) => setScreen({ kind: 'history', id: entry.id })}
        onNewCheck={startNewCheck}
      />
      <ToolDescription text="Finds a site's XML sitemap and lists every page it references, so you can review the current site hierarchy at a glance." />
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

function ResultsView({ origin, result }: { origin: string; result: SitemapCheckResult }) {
  return (
    <div className="results-max-width">
      <div className="results-header">
        <h2 style={{ margin: 0 }}>{origin}</h2>
        {result.sitemapFound && (
          <button
            className="btn"
            onClick={() => downloadText(textReport(origin, result), `${displayHost(origin)}-sitemap.txt`)}
          >
            Download as .txt…
          </button>
        )}
      </div>
      {!result.sitemapFound ? (
        <p className={'results-status flagged'}>No sitemap was found for this site.</p>
      ) : (
        <>
          <p className={'results-status pass'}>
            Found {result.pageCount} page{result.pageCount === 1 ? '' : 's'}
            {result.truncated ? ' (list truncated)' : ''} at{' '}
            <a href={result.sitemapUrl ?? undefined} target="_blank" rel="noreferrer">
              {result.sitemapUrl}
            </a>
          </p>
          <pre className="mono sitemap-list">{result.urls.join('\n')}</pre>
        </>
      )}
    </div>
  );
}
