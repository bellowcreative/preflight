import Foundation

struct TrackingConfig {
    var url: String

    var isValid: Bool {
        guard let parsed = URL(string: url.trimmingCharacters(in: .whitespacesAndNewlines)) else { return false }
        return parsed.scheme == "http" || parsed.scheme == "https"
    }
}

struct DetectedTracker: Codable, Hashable, Identifiable {
    var id: String { key }
    let key: String
    let name: String
    let detectedId: String?
    /// Real server file path, only ever populated in the rare case the
    /// tracker's own script loaded from the site's own domain rather than
    /// a third-party CDN (most trackers load from Google's/Meta's own CDN,
    /// so this is usually nil — that's expected, not a bug).
    let scriptPath: String?
    /// Best-effort WordPress plugin attribution based on known asset paths
    /// and HTML markers. A heuristic, not a guarantee — nil doesn't mean
    /// there's no plugin, just that none of the known signatures matched.
    let likelySource: String?
}

struct TrackingCheckResult: Codable, Hashable {
    let found: [DetectedTracker]
    let loadError: String?
}

struct TrackingResults {
    var config: TrackingConfig
    var result: TrackingCheckResult?
}

struct TrackingHistoryEntry: HistoryEntry {
    let id: UUID
    let url: String
    let timestamp: Date
    let passed: Bool
    let outputDirectoryPath: String?
    let result: TrackingCheckResult?

    init(id: UUID = UUID(), timestamp: Date = Date(), results: TrackingResults) {
        self.id = id
        self.url = results.config.url
        self.timestamp = timestamp
        self.passed = true // informational tool — no pass/fail concept
        self.outputDirectoryPath = nil
        self.result = results.result
    }

    func toResults() -> TrackingResults {
        TrackingResults(config: TrackingConfig(url: url), result: result)
    }
}
