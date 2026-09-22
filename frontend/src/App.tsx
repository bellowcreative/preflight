import { useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { SettingsModal } from './components/SettingsModal';
import { DnsLookup } from './tools/DnsLookup';
import { SitemapLookup } from './tools/SitemapLookup';
import { SecurityScan } from './tools/SecurityScan';
import { TrackingLookup } from './tools/TrackingLookup';
import { BrokenLinkChecker } from './tools/BrokenLinkChecker';
import { CrossBrowserCheck } from './tools/CrossBrowserCheck';
import type { ToolId } from './toolsMeta';

function ToolPanel({ id }: { id: ToolId }) {
  switch (id) {
    case 'dns':
      return <DnsLookup />;
    case 'sitemap':
      return <SitemapLookup />;
    case 'security':
      return <SecurityScan />;
    case 'tracking':
      return <TrackingLookup />;
    case 'broken-links':
      return <BrokenLinkChecker />;
    case 'cross-browser':
      return <CrossBrowserCheck />;
  }
}

function App() {
  const [selected, setSelected] = useState<ToolId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="app-shell">
      <Sidebar selected={selected} onSelect={setSelected} onOpenSettings={() => setSettingsOpen(true)} />
      {selected ? (
        <ToolPanel key={selected} id={selected} />
      ) : (
        <div className="detail empty-state">
          <p className="text-secondary">Select a tool to get started.</p>
        </div>
      )}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

export default App;
