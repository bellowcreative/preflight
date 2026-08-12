import Foundation

struct BrokenLinkConfig {
    var url: String
    var maxPages: Int = 50

    var isValid: Bool {
        guard let parsed = URL(string: url.trimmingCharacters(in: .whitespacesAndNewlines)) else { return false }
        return parsed.scheme == "http" || parsed.scheme == "https"
    }

    /// A fresh config for a new run, with maxPages seeded from the user's
    /// stored default (Settings).
    static func makeDefault(url: String = "") -> BrokenLinkConfig {
        BrokenLinkConfig(url: url, maxPages: AppSettings.defaultMaxPages)
    }
}

struct LinkIssue: Identifiable, Codable, Hashable {
    var id: String { url }
    let url: String
    let status: Int?
    let error: String?
    let foundOn: [String]

    var statusLabel: String {
        if let status { return "\(status)" }
        if let error { return error }
        return "unknown"
    }
}

struct LinkSummary: Codable {
    var pagesCrawled: Int = 0
    var linksChecked: Int = 0
    var broken: [LinkIssue] = []
    var unverifiable: [LinkIssue] = []
}

struct BrokenLinkResults {
    var config: BrokenLinkConfig
    var linkSummary: LinkSummary?

    var isPassing: Bool { linkSummary?.broken.isEmpty ?? true }
}

struct BrokenLinkHistoryEntry: HistoryEntry {
    let id: UUID
    let url: String
    let timestamp: Date
    let passed: Bool
    let maxPages: Int
    let outputDirectoryPath: String?
    let linkSummary: LinkSummary?

    init(id: UUID = UUID(), timestamp: Date = Date(), results: BrokenLinkResults) {
        self.id = id
        self.url = results.config.url
        self.timestamp = timestamp
        self.passed = results.isPassing
        self.maxPages = results.config.maxPages
        self.outputDirectoryPath = nil
        self.linkSummary = results.linkSummary
    }

    init(id: UUID = UUID(), url: String, timestamp: Date, passed: Bool, maxPages: Int, linkSummary: LinkSummary?) {
        self.id = id
        self.url = url
        self.timestamp = timestamp
        self.passed = passed
        self.maxPages = maxPages
        self.outputDirectoryPath = nil
        self.linkSummary = linkSummary
    }

    func toResults() -> BrokenLinkResults {
        var results = BrokenLinkResults(config: BrokenLinkConfig(url: url, maxPages: maxPages))
        results.linkSummary = linkSummary
        return results
    }
}
