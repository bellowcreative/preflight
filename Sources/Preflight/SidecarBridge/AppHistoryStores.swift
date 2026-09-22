import Foundation
import Observation

/// Owns all 6 tools' history stores as one shared instance, injected via
/// the SwiftUI environment into both the main window and the Settings
/// scene. Sharing the actual instances (rather than each tool view
/// creating its own) is what lets "Clear All History" in Settings show up
/// immediately in an already-open tool view instead of requiring a relaunch.
@Observable
final class AppHistoryStores {
    let crossBrowser = HistoryStore<CrossBrowserHistoryEntry>(fileName: "cross_browser_history.json", cap: 10)
    let brokenLink = HistoryStore<BrokenLinkHistoryEntry>(fileName: "broken_link_history.json", cap: 10)
    let security = HistoryStore<SecurityHistoryEntry>(fileName: "security_history.json", cap: 10)
    let dns = HistoryStore<DNSHistoryEntry>(fileName: "dns_history.json", cap: 10)
    let tracking = HistoryStore<TrackingHistoryEntry>(fileName: "tracking_history.json", cap: 10)
    let sitemap = HistoryStore<SitemapHistoryEntry>(fileName: "sitemap_history.json", cap: 10)

    func clearAll() {
        crossBrowser.clearAll()
        brokenLink.clearAll()
        security.clearAll()
        dns.clearAll()
        tracking.clearAll()
        sitemap.clearAll()
    }
}
