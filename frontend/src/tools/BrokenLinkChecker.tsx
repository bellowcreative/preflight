import { useCallback, useEffect, useRef, useState } from 'react';
import { ToolHeaderBar } from '../components/ToolHeaderBar';
import { ToolDescription } from '../components/ToolDescription';
import { ErrorBanner } from '../components/ErrorBanner';
import { ProgressPanel } from '../components/ProgressPanel';
import { useCheckStream } from '../lib/useCheckStream';
import { addHistoryEntry, loadHistory, loadSettings } from '../lib/storage';
import { normalizeOrigin, normalizeUrl } from '../lib/domain';
import type { HistoryEntry, LinkIssue, LinkSummary, StreamEvent } from '../types';

type Screen = { kind: 'form' } | { kind: 'results' } | { kind: 'history'; id: string };

function textReport(origin: string, result: LinkSummary): string {
  const lines: string[] = [];
  lines.push(`Broken Link Report for ${origin}`);
  lines.push(`Generated ${new Date().toLocaleString()}`);
  lines.push('');
  lines.push(`Pages crawled: ${result.pagesCrawled}`);
  lines.push(`Links checked: ${result.linksChecked}`);
  lines.push(`Broken links: ${result.broken.length}`);
  lines.push(`Unverifiable links: ${result.unverifiable.length}`);
  lines.push('');
  lines.push('=== Broken Links ===');
  if (result.broken.length) {
    for (const issue of result.broken) {
      lines.push(`${issue.url}`);
      lines.push(`  Status: ${issue.status ?? '(no response)'}${issue.error ? ` — ${issue.error}` : ''}`);
      lines.push(`  Found on: ${issue.foundOn.join(', ')}`);
      lines.push('');
    }
  } else {
    lines.push('None found.');
    lines.push('');
  }
  lines.push('=== Unverifiable Links ===');
  if (result.unverifiable.length) {
    for (const issue of result.unverifiable) {
      lines.push(`${issue.url}`);
      lines.push(`  Status: ${issue.status ?? '(no response)'}${issue.error ? ` — ${issue.error}` : ''}`);
      lines.push(`  Found on: ${issue.foundOn.join(', ')}`);
      lines.push('');
    }
  } else {
    lines.push('None found.');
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

export function BrokenLinkChecker() {
  const [input, setInput] = useState('');
  const [maxPages, setMaxPages] = useState(() => loadSettings().defaultMaxPages);
  const [screen, setScreen] = useState<Screen>({ kind: 'form' });
  const [result, setResult] = useState<LinkSummary | null>(null);
  const [historyEntries, setHistoryEntries] = useState(() => loadHistory<LinkSummary>('broken-links'));
  const resultRef = useRef<LinkSummary | null>(null);
  const runOriginRef = useRef('');
  const [crawlStatus, setCrawlStatus] = useState<{ visited: number; queued: number; maxPages: number } | null>(null);
  const [checkStatus, setCheckStatus] = useState<{ checked: number; total: number } | null>(null);

  const onEvent = useCallback((event: StreamEvent) => {
    if (event.type === 'crawl_progress') {
      setCrawlStatus({ visited: event.visited ?? 0, queued: event.queued ?? 0, maxPages: event.maxPages ?? 0 });
    } else if (event.type === 'link_check_progress') {
      setCheckStatus({ checked: event.checked ?? 0, total: event.total ?? 0 });
    } else if (event.type === 'broken_link') {
      const issue: LinkIssue = { url: event.url ?? '', status: event.status ?? null, error: event.error ?? null, foundOn: event.foundOn ?? [] };
      if (!resultRef.current) resultRef.current = { pagesCrawled: 0, linksChecked: 0, broken: [], unverifiable: [] };
      resultRef.current.broken.push(issue);
    } else if (event.type === 'unverifiable_link') {
      const issue: LinkIssue = { url: event.url ?? '', status: event.status ?? null, error: event.error ?? null, foundOn: event.foundOn ?? [] };
      if (!resultRef.current) resultRef.current = { pagesCrawled: 0, linksChecked: 0, broken: [], unverifiable: [] };
      resultRef.current.unverifiable.push(issue);
    } else if (event.type === 'summary' && event.links) {
      if (!resultRef.current) resultRef.current = { pagesCrawled: 0, linksChecked: 0, broken: [], unverifiable: [] };
      resultRef.current.pagesCrawled = event.links.pagesCrawled;
      resultRef.current.linksChecked = event.links.linksChecked;
      setResult({ ...resultRef.current });
    }
  }, []);

  const stream = useCheckStream(onEvent);
  const isValid = normalizeUrl(input) !== null && maxPages >= 1 && maxPages <= 500;

  const phaseHeadline = (): string => {
    if (checkStatus) return `Checking links (${checkStatus.checked}/${checkStatus.total})…`;
    if (crawlStatus) return `Crawling pages (${crawlStatus.visited}/${crawlStatus.maxPages})…`;
    return 'Running check…';
  };

  const startRun = () => {
    const url = normalizeUrl(input);
    const origin = normalizeOrigin(input);
    if (!url || !origin) return;
    runOriginRef.current = origin;
    resultRef.current = null;
    setResult(null);
    setCrawlStatus(null);
    setCheckStatus(null);
    setScreen({ kind: 'results' });
    stream.start('/api/broken-links', { url, maxPages });
  };

  const startNewCheck = () => {
    setInput('');
    setResult(null);
    stream.reset();
    setScreen({ kind: 'form' });
  };

  useEffect(() => {
    if (!stream.completedNormally || !resultRef.current) return;
    const entry: HistoryEntry<LinkSummary> = {
      id: crypto.randomUUID(),
      url: runOriginRef.current,
      timestamp: new Date().toISOString(),
      passed: resultRef.current.broken.length === 0,
      result: resultRef.current,
    };
    setHistoryEntries(addHistoryEntry('broken-links', entry));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream.completedNormally]);

  const displayed: { origin: string; result: LinkSummary | null } =
    screen.kind === 'history'
      ? (() => {
          const entry = historyEntries.find((e) => e.id === screen.id);
          return { origin: entry?.url ?? '', result: entry?.result ?? null };
        })()
      : { origin: runOriginRef.current || input, result };

  return (
    <div className="detail">
      <ToolHeaderBar
        title="Broken Link Checker"
        entries={historyEntries}
        onSelectEntry={(entry) => setScreen({ kind: 'history', id: entry.id })}
        onNewCheck={startNewCheck}
      />
      <ToolDescription text="Crawls a site's internal pages and checks every link it finds, flagging broken links and ones that couldn't be verified." />
      <div className="tool-body">
        {screen.kind === 'history' ? (
          displayed.result ? (
            <ResultsView origin={displayed.origin} result={displayed.result} />
          ) : (
            <p className="text-secondary">This run is no longer available.</p>
          )
        ) : stream.isRunning ? (
          <ProgressPanel
            headline={phaseHeadline()}
            progress={checkStatus ? { checked: checkStatus.checked, total: checkStatus.total } : null}
            logLines={stream.logLines}
            onCancel={stream.cancel}
          />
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
            <label className="field-label" style={{ marginTop: 16 }}>
              Max pages to crawl
            </label>
            <input
              className="text-input"
              type="number"
              min={1}
              max={500}
              value={maxPages}
              onChange={(e) => setMaxPages(parseInt(e.target.value, 10) || 1)}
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

function IssueList({ issues }: { issues: LinkIssue[] }) {
  return (
    <div className="tracker-list">
      {issues.map((issue) => (
        <div className="tracker-card" key={issue.url}>
          <div className="tracker-card-title mono" style={{ fontSize: 13 }}>
            {issue.url}
          </div>
          <div className="dl-row">
            <dt>Status</dt>
            <dd style={{ margin: 0 }}>
              {issue.status ?? '(no response)'}
              {issue.error ? ` — ${issue.error}` : ''}
            </dd>
          </div>
          <div className="dl-row">
            <dt>Found on</dt>
            <dd style={{ margin: 0, fontSize: 12 }}>{issue.foundOn.join(', ')}</dd>
          </div>
        </div>
      ))}
    </div>
  );
}

function ResultsView({ origin, result }: { origin: string; result: LinkSummary }) {
  const passing = result.broken.length === 0;
  return (
    <div className="results-max-width">
      <div className="results-header">
        <h2 style={{ margin: 0 }}>{origin}</h2>
        <button className="btn" onClick={() => downloadText(textReport(origin, result), `${origin.replace(/^https?:\/\//, '')}-broken-links.txt`)}>
          Download as .txt…
        </button>
      </div>
      <p className={`results-status ${passing ? 'pass' : 'flagged'}`}>
        {passing ? '✓ No broken links found' : `⚠ ${result.broken.length} broken link${result.broken.length === 1 ? '' : 's'} found`}
      </p>
      <div className="stat-row">
        <div className="stat-tile">
          <div className="value">{result.pagesCrawled}</div>
          <div className="label">Pages Crawled</div>
        </div>
        <div className="stat-tile">
          <div className="value">{result.linksChecked}</div>
          <div className="label">Links Checked</div>
        </div>
        <div className="stat-tile broken">
          <div className="value">{result.broken.length}</div>
          <div className="label">Broken</div>
        </div>
        <div className="stat-tile unverifiable">
          <div className="value">{result.unverifiable.length}</div>
          <div className="label">Unverifiable</div>
        </div>
      </div>

      {result.broken.length > 0 && (
        <>
          <h3 className="section-heading" style={{ marginTop: 24 }}>
            Broken Links
          </h3>
          <IssueList issues={result.broken} />
        </>
      )}

      {result.unverifiable.length > 0 && (
        <>
          <h3 className="section-heading" style={{ marginTop: 24 }}>
            Unverifiable Links
          </h3>
          <IssueList issues={result.unverifiable} />
        </>
      )}
    </div>
  );
}
