interface Props {
  headline: string;
  subtitle?: string | null;
  progress?: { checked: number; total: number } | null;
  logLines: string[];
  onCancel: () => void;
}

export function ProgressPanel({ headline, subtitle, progress, logLines, onCancel }: Props) {
  return (
    <div className="progress-view">
      <div className="progress-header">
        <div className="spinner" />
        <div className="headline">{headline}</div>
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {subtitle && <div className="text-secondary">{subtitle}</div>}
      {progress && progress.total > 0 && (
        <div className="progress-bar-track">
          <div
            className="progress-bar-fill"
            style={{ width: `${Math.min(100, (progress.checked / progress.total) * 100)}%` }}
          />
        </div>
      )}
      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: 0 }} />
      <div className="progress-log">{logLines.join('\n')}</div>
    </div>
  );
}
