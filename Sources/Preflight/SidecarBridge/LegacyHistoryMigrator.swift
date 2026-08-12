import Foundation

/// One-time migration from the pre-V1-restructure history.json (a single
/// combined "screenshots + links in one entry" schema) into the new
/// per-tool history stores. Runs once at app launch; the old file is
/// removed afterward so this never re-applies. Screenshot files on disk
/// aren't moved — only the history records are restructured, and the old
/// absolute screenshotPath values keep working as-is.
enum LegacyHistoryMigrator {
    private static let didMigrateKey = "didMigrateLegacyHistoryV1"

    static func migrateIfNeeded() {
        guard !UserDefaults.standard.bool(forKey: didMigrateKey) else { return }
        UserDefaults.standard.set(true, forKey: didMigrateKey)

        let oldFileURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Preflight", isDirectory: true)
            .appendingPathComponent("history.json")

        guard let data = try? Data(contentsOf: oldFileURL) else { return }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        guard let legacyEntries = try? decoder.decode([LegacyHistoryEntry].self, from: data) else { return }

        var crossBrowserEntries: [CrossBrowserHistoryEntry] = []
        var brokenLinkEntries: [BrokenLinkHistoryEntry] = []

        for legacy in legacyEntries {
            if !legacy.screenshots.isEmpty {
                let passed = legacy.screenshots.allSatisfy { !$0.loadFailed && $0.brokenImages.isEmpty }
                crossBrowserEntries.append(CrossBrowserHistoryEntry(
                    url: legacy.url,
                    timestamp: legacy.timestamp,
                    passed: passed,
                    desktopOnly: legacy.desktopOnly,
                    mobileOnly: legacy.mobileOnly,
                    outputDirectoryPath: legacy.outputDirectoryPath,
                    screenshots: legacy.screenshots
                ))
            }
            if let linkSummary = legacy.linkSummary {
                brokenLinkEntries.append(BrokenLinkHistoryEntry(
                    url: legacy.url,
                    timestamp: legacy.timestamp,
                    passed: linkSummary.broken.isEmpty,
                    maxPages: legacy.maxPages,
                    linkSummary: linkSummary
                ))
            }
        }

        HistoryStore<CrossBrowserHistoryEntry>(fileName: "cross_browser_history.json", cap: 10).seed(crossBrowserEntries)
        HistoryStore<BrokenLinkHistoryEntry>(fileName: "broken_link_history.json", cap: 10).seed(brokenLinkEntries)

        try? FileManager.default.removeItem(at: oldFileURL)
    }

    private struct LegacyHistoryEntry: Decodable {
        let url: String
        let timestamp: Date
        let desktopOnly: Bool
        let mobileOnly: Bool
        let maxPages: Int
        let outputDirectoryPath: String
        let screenshots: [ScreenshotResult]
        let linkSummary: LinkSummary?
    }
}
