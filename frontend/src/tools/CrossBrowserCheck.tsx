import { useEffect, useRef, useState } from 'react';
import { ToolHeaderBar } from '../components/ToolHeaderBar';
import { ToolDescription } from '../components/ToolDescription';
import { addHistoryEntry, loadHistory, loadSettings, type ViewportOption } from '../lib/storage';
import { normalizeUrl } from '../lib/domain';
import type { HistoryEntry } from '../types';

interface Device {
  label: string;
  width: number;
  height: number;
}

const DEVICES: Record<'desktop' | 'tablet' | 'mobile', Device> = {
  desktop: { label: 'Desktop', width: 1440, height: 900 },
  tablet: { label: 'Tablet', width: 820, height: 1180 },
  mobile: { label: 'Mobile', width: 390, height: 844 },
};

function devicesForOption(option: ViewportOption): Device[] {
  if (option === 'desktop') return [DEVICES.desktop];
  if (option === 'mobile') return [DEVICES.mobile];
  return [DEVICES.desktop, DEVICES.tablet, DEVICES.mobile];
}

// No result payload is stored beyond the URL and viewport choice — there's
// nothing to persist (no screenshots), so history here is really just a
// quick-recall list of past URLs/viewport combinations.
interface CrossBrowserRunMeta {
  viewport: ViewportOption;
}

type Screen = { kind: 'form' } | { kind: 'preview' };

function useContainerWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

// There is no reliable way to detect from JS whether a cross-origin iframe
// was blocked by X-Frame-Options/CSP — the load event fires the same way
// either way, and slow-but-legitimate pages can take a long time to settle.
// So this only shows a brief loading spinner (capped, so it never spins
// forever) rather than guessing at a "blocked" state.
function DeviceFrame({ device, url, reloadKey }: { device: Device; url: string; reloadKey: number }) {
  const [containerRef, containerWidth] = useContainerWidth();
  const [loading, setLoading] = useState(true);
  const scale = containerWidth > 0 ? Math.min(1, containerWidth / device.width) : 1;
  const scaledHeight = device.height * scale;

  useEffect(() => {
    setLoading(true);
    const timer = window.setTimeout(() => setLoading(false), 4000);
    return () => window.clearTimeout(timer);
  }, [url, reloadKey]);

  return (
    <div className="device-frame" style={{ width: '100%', maxWidth: device.width }}>
      <div className="device-frame-label">
        <span>
          {device.label} — {device.width}×{device.height}
        </span>
        <a href={url} target="_blank" rel="noreferrer">
          Open directly ↗
        </a>
      </div>
      <div ref={containerRef} style={{ width: '100%', height: scaledHeight, position: 'relative', background: '#fff' }}>
        <iframe
          key={reloadKey}
          src={url}
          title={`${device.label} preview`}
          width={device.width}
          height={device.height}
          onLoad={() => setLoading(false)}
          style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}
        />
        {loading && (
          <div className="iframe-loading-overlay">
            <div className="spinner" />
          </div>
        )}
      </div>
    </div>
  );
}

export function CrossBrowserCheck() {
  const [input, setInput] = useState('');
  const [viewport, setViewport] = useState<ViewportOption>(() => loadSettings().defaultViewport);
  const [screen, setScreen] = useState<Screen>({ kind: 'form' });
  const [activeUrl, setActiveUrl] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [historyEntries, setHistoryEntries] = useState(() => loadHistory<null>('cross-browser'));

  const isValid = normalizeUrl(input) !== null;

  const startPreview = (urlOverride?: string, viewportOverride?: ViewportOption) => {
    const url = normalizeUrl(urlOverride ?? input);
    if (!url) return;
    const usedViewport = viewportOverride ?? viewport;
    setActiveUrl(url);
    setViewport(usedViewport);
    setReloadKey((k) => k + 1);
    setScreen({ kind: 'preview' });

    const entry: HistoryEntry<null> = {
      id: crypto.randomUUID(),
      url,
      timestamp: new Date().toISOString(),
      passed: true,
      result: null,
      meta: { viewport: usedViewport } satisfies CrossBrowserRunMeta,
    };
    setHistoryEntries(addHistoryEntry('cross-browser', entry));
  };

  const startNewCheck = () => {
    setInput('');
    setActiveUrl('');
    setScreen({ kind: 'form' });
  };

  return (
    <div className="detail">
      <ToolHeaderBar
        title="Cross Browser Check"
        entries={historyEntries}
        onSelectEntry={(entry) => {
          setInput(entry.url);
          const meta = entry.meta as CrossBrowserRunMeta | undefined;
          startPreview(entry.url, meta?.viewport);
        }}
        onNewCheck={startNewCheck}
      />
      <ToolDescription text="Displays the site live inside simulated device frames at common desktop, tablet, and mobile viewport sizes, so you can check responsive layout without leaving PreFlight." />
      <div className="tool-body">
        {screen.kind === 'form' ? (
          <div className="form-max-width">
            <label className="field-label">Website URL</label>
            <input
              className="text-input"
              placeholder="example.com"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && isValid && startPreview()}
            />
            <label className="field-label" style={{ marginTop: 16 }}>
              Viewports
            </label>
            <div className="segmented-control">
              {(['desktop', 'mobile', 'both'] as ViewportOption[]).map((opt) => (
                <button
                  key={opt}
                  className={`segmented-option ${viewport === opt ? 'active' : ''}`}
                  onClick={() => setViewport(opt)}
                  type="button"
                >
                  {opt === 'desktop' ? 'Desktop' : opt === 'mobile' ? 'Mobile' : 'All Three'}
                </button>
              ))}
            </div>
            <p className="text-tertiary" style={{ fontSize: 12, marginTop: 8 }}>
              This checks responsive layout at each viewport size using your browser's own rendering engine — it doesn't
              test true cross-engine differences (Chromium vs. WebKit vs. Firefox) the way a native screenshot comparison
              would.
            </p>
            <button className="btn btn-primary full-width" style={{ marginTop: 16 }} disabled={!isValid} onClick={() => startPreview()}>
              Preview
            </button>
          </div>
        ) : (
          <div>
            <div className="results-header">
              <h2 style={{ margin: 0, wordBreak: 'break-all' }}>{activeUrl}</h2>
              <button className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                Reload
              </button>
            </div>
            <p className="text-tertiary" style={{ fontSize: 12, marginBottom: 12 }}>
              If a preview below stays blank, that site likely blocks being displayed in an embedded frame — use "Open
              directly" to view it in its own tab.
            </p>
            <div className="device-frame-row">
              {devicesForOption(viewport).map((device) => (
                <DeviceFrame key={device.label} device={device} url={activeUrl} reloadKey={reloadKey} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
