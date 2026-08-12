import Foundation

/// The 3-way viewport choice shown as a radio group in Cross Browser
/// Check's form, and as the default picker in Settings.
enum ViewportOption: String, CaseIterable, Identifiable {
    case desktop, mobile, both

    var id: String { rawValue }

    var label: String {
        switch self {
        case .desktop: return "Desktop"
        case .mobile: return "Mobile"
        case .both: return "Both"
        }
    }
}

struct CrossBrowserConfig {
    var url: String
    var desktopOnly: Bool = false
    var mobileOnly: Bool = false

    var isValid: Bool {
        guard let parsed = URL(string: url.trimmingCharacters(in: .whitespacesAndNewlines)) else { return false }
        return parsed.scheme == "http" || parsed.scheme == "https"
    }

    /// A fresh config for a new run, with desktopOnly/mobileOnly seeded
    /// from the user's stored default viewport preference (Settings).
    static func makeDefault(url: String = "") -> CrossBrowserConfig {
        var config = CrossBrowserConfig(url: url)
        switch AppSettings.defaultViewport {
        case .desktop: config.desktopOnly = true
        case .mobile: config.mobileOnly = true
        case .both: break
        }
        return config
    }
}

struct ScreenshotResult: Identifiable, Codable, Hashable {
    var id: String { "\(viewport)-\(engine)" }
    let engine: String
    let viewport: String
    let httpStatus: Int?
    let status: String
    let brokenImages: [String]
    let screenshotPath: String

    var hasWarnings: Bool { !brokenImages.isEmpty }
    /// True for any non-"ok" status, including "ok | screenshot failed: …"
    /// (page loaded fine but the screenshot itself couldn't be captured/saved).
    var loadFailed: Bool { status != "ok" }

    var engineDisplayName: String {
        switch engine {
        case "chrome": return "Chrome"
        case "firefox": return "Firefox"
        case "safari": return "Safari"
        default: return engine.capitalized
        }
    }

    var viewportDisplayName: String { viewport.capitalized }
}

struct CrossBrowserResults {
    var config: CrossBrowserConfig
    var screenshots: [ScreenshotResult] = []

    var screenshotsByViewport: [(viewport: String, results: [ScreenshotResult])] {
        let order = ["desktop", "tablet", "mobile"]
        let grouped = Dictionary(grouping: screenshots, by: { $0.viewport })
        return order.compactMap { key in
            guard let items = grouped[key] else { return nil }
            let engineOrder = ["chrome", "firefox", "safari"]
            let sorted = items.sorted { a, b in
                (engineOrder.firstIndex(of: a.engine) ?? 99) < (engineOrder.firstIndex(of: b.engine) ?? 99)
            }
            return (viewport: key, results: sorted)
        }
    }

    var isPassing: Bool {
        screenshots.allSatisfy { !$0.loadFailed && $0.brokenImages.isEmpty }
    }
}

struct CrossBrowserHistoryEntry: HistoryEntry {
    let id: UUID
    let url: String
    let timestamp: Date
    let passed: Bool
    let desktopOnly: Bool
    let mobileOnly: Bool
    let outputDirectoryPath: String?
    let screenshots: [ScreenshotResult]

    init(id: UUID = UUID(), timestamp: Date = Date(), outputDirectory: URL, results: CrossBrowserResults) {
        self.id = id
        self.url = results.config.url
        self.timestamp = timestamp
        self.passed = results.isPassing
        self.desktopOnly = results.config.desktopOnly
        self.mobileOnly = results.config.mobileOnly
        self.outputDirectoryPath = outputDirectory.path
        self.screenshots = results.screenshots
    }

    init(id: UUID = UUID(), url: String, timestamp: Date, passed: Bool, desktopOnly: Bool, mobileOnly: Bool, outputDirectoryPath: String?, screenshots: [ScreenshotResult]) {
        self.id = id
        self.url = url
        self.timestamp = timestamp
        self.passed = passed
        self.desktopOnly = desktopOnly
        self.mobileOnly = mobileOnly
        self.outputDirectoryPath = outputDirectoryPath
        self.screenshots = screenshots
    }

    func toResults() -> CrossBrowserResults {
        var results = CrossBrowserResults(config: CrossBrowserConfig(url: url, desktopOnly: desktopOnly, mobileOnly: mobileOnly))
        results.screenshots = screenshots
        return results
    }
}
