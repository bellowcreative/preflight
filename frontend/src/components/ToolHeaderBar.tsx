import type { HistoryEntry } from '../types';

interface Props<T> {
  title: string;
  entries: HistoryEntry<T>[];
  onSelectEntry: (entry: HistoryEntry<T>) => void;
  onNewCheck: () => void;
}

export function ToolHeaderBar<T>({ title, entries, onSelectEntry, onNewCheck }: Props<T>) {
  return (
    <div className="tool-header">
      <h1>{title}</h1>
      <div className="tool-header-actions">
        {entries.length > 0 && (
          <details className="history-menu">
            <summary className="btn">History</summary>
            <ul className="history-menu-list">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <button
                    onClick={(e) => {
                      onSelectEntry(entry);
                      // Close the <details> popover after selecting.
                      (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
                    }}
                  >
                    {entry.url} — {new Date(entry.timestamp).toLocaleString()}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <button className="btn" onClick={onNewCheck}>
          + New Check
        </button>
      </div>
    </div>
  );
}
