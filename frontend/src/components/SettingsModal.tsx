import { useState } from 'react';
import { clearAllHistory, loadSettings, saveSettings, type ViewportOption } from '../lib/storage';

interface Props {
  onClose: () => void;
}

type Tab = 'defaults' | 'data';

export function SettingsModal({ onClose }: Props) {
  const [tab, setTab] = useState<Tab>('defaults');
  const [settings, setSettings] = useState(() => loadSettings());
  const [cleared, setCleared] = useState(false);

  const update = (patch: Partial<ReturnType<typeof loadSettings>>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: 16 }}>Settings</h2>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="modal-tabs">
          <button className={`modal-tab ${tab === 'defaults' ? 'active' : ''}`} onClick={() => setTab('defaults')}>
            Defaults
          </button>
          <button className={`modal-tab ${tab === 'data' ? 'active' : ''}`} onClick={() => setTab('data')}>
            Data
          </button>
        </div>
        <div className="modal-body">
          {tab === 'defaults' ? (
            <>
              <label className="field-label">Default viewport for Cross Browser Check</label>
              <div className="segmented-control" style={{ marginBottom: 20 }}>
                {(['desktop', 'mobile', 'both'] as ViewportOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className={`segmented-option ${settings.defaultViewport === opt ? 'active' : ''}`}
                    onClick={() => update({ defaultViewport: opt })}
                  >
                    {opt === 'desktop' ? 'Desktop' : opt === 'mobile' ? 'Mobile' : 'All Three'}
                  </button>
                ))}
              </div>

              <label className="field-label">Default max pages for Broken Link Checker</label>
              <input
                className="text-input"
                type="number"
                min={1}
                max={500}
                value={settings.defaultMaxPages}
                onChange={(e) => update({ defaultMaxPages: Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 1)) })}
              />
            </>
          ) : (
            <>
              <p className="text-secondary" style={{ marginTop: 0 }}>
                PreFlight stores your check history locally in this browser only — nothing is uploaded or shared. Clearing
                it removes every tool's saved runs from this device.
              </p>
              <button
                className="btn"
                onClick={() => {
                  clearAllHistory();
                  setCleared(true);
                }}
              >
                Clear All History
              </button>
              {cleared && (
                <p className="text-tertiary" style={{ fontSize: 12, marginTop: 8 }}>
                  History cleared. Reopen a tool to see the empty state.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
