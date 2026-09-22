import SwiftUI

// Declaration order drives the nav list order (via CaseIterable.allCases) —
// keep these alphabetical by title.
enum Tool: String, CaseIterable, Identifiable {
    case brokenLinks
    case crossBrowser
    case dns
    case security
    case sitemap
    case tracking

    var id: String { rawValue }

    var title: String {
        switch self {
        case .brokenLinks: return "Broken Link Checker"
        case .crossBrowser: return "Cross Browser Check"
        case .dns: return "DNS & WHOIS Lookup"
        case .security: return "Security & SSL Scan"
        case .sitemap: return "Sitemap Lookup"
        case .tracking: return "Tracking & Pixel Lookup"
        }
    }

    var icon: String {
        switch self {
        case .brokenLinks: return "link"
        case .crossBrowser: return "rectangle.on.rectangle"
        case .dns: return "server.rack"
        case .security: return "lock.shield"
        case .sitemap: return "list.bullet.indent"
        case .tracking: return "target"
        }
    }
}

struct ContentView: View {
    @State private var selectedTool: Tool?

    var body: some View {
        NavigationSplitView {
            List(selection: $selectedTool) {
                ForEach(Tool.allCases) { tool in
                    Label(tool.title, systemImage: tool.icon)
                        .tag(tool)
                }
            }
            .listStyle(.sidebar)
            .navigationSplitViewColumnWidth(min: 220, ideal: 250)
            .safeAreaInset(edge: .top) {
                HStack(spacing: 8) {
                    BrandLogotype(width: 100)
                    Text("PreFlight")
                        .font(.headline)
                        .foregroundStyle(.white)
                    Spacer()
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(Color.black.opacity(0.92))
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 0) {
                    Divider()
                    SettingsLink {
                        Label("Settings", systemImage: "gearshape")
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .buttonStyle(.plain)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                }
            }
        } detail: {
            Group {
                switch selectedTool {
                case .crossBrowser: CrossBrowserCheckView()
                case .brokenLinks: BrokenLinkCheckerView()
                case .security: SecurityCheckView()
                case .dns: DNSCheckView()
                case .sitemap: SitemapCheckView()
                case .tracking: TrackingCheckView()
                case .none: EmptyToolState()
                }
            }
            .frame(minWidth: 560, minHeight: 480)
        }
    }
}

private struct EmptyToolState: View {
    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: "checklist")
                .font(.system(size: 40))
                .foregroundStyle(.tertiary)
            Text("Select a tool to get started")
                .font(.title3)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
