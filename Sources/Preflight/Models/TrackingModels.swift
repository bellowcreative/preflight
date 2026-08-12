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
