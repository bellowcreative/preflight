import { TOOLS, type ToolId } from '../toolsMeta';

interface Props {
  selected: ToolId | null;
  onSelect: (id: ToolId) => void;
  onOpenSettings: () => void;
}

export function Sidebar({ selected, onSelect, onOpenSettings }: Props) {
  return (
    <div className="sidebar">
      <div className="sidebar-brand">
        <img src="/branding/logotype-dark.svg" alt="Bellow" />
        <span>PreFlight</span>
      </div>
      <nav className="sidebar-nav">
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            className={`sidebar-nav-item${selected === tool.id ? ' active' : ''}`}
            onClick={() => onSelect(tool.id)}
          >
            <span aria-hidden>{tool.icon}</span>
            {tool.title}
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">
        <button className="sidebar-nav-item" onClick={onOpenSettings}>
          <span aria-hidden>⚙️</span>
          Settings
        </button>
      </div>
    </div>
  );
}
