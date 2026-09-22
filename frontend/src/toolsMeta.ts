// Declaration order drives the sidebar order — keep alphabetical by title,
// matching the macOS app's convention.
export const TOOLS = [
  { id: 'broken-links', title: 'Broken Link Checker', icon: '🔗' },
  { id: 'cross-browser', title: 'Cross Browser Check', icon: '🖥️' },
  { id: 'dns', title: 'DNS & WHOIS Lookup', icon: '🌐' },
  { id: 'security', title: 'Security & SSL Scan', icon: '🔒' },
  { id: 'sitemap', title: 'Sitemap Lookup', icon: '🗂️' },
  { id: 'tracking', title: 'Tracking & Pixel Lookup', icon: '🎯' },
] as const;

export type ToolId = (typeof TOOLS)[number]['id'];
