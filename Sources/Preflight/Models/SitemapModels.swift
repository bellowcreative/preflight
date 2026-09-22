import Foundation

struct SitemapConfig {
    var url: String

    /// Accepts a bare domain ("example.com") or a full URL and normalizes
    /// to just scheme + host — sitemaps are looked up from the site's
    /// origin regardless of what path was typed.
    var normalizedOrigin: String? {
        let trimmed = url.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        if let parsed = URL(string: trimmed), let scheme = parsed.scheme, let host = parsed.host,
           scheme == "http" || scheme == "https" {
            return "\(scheme)://\(host)"
        }
        if !trimmed.contains(" "), trimmed.contains("."), !trimmed.hasPrefix(".") {
            let hostOnly = trimmed.split(separator: "/", maxSplits: 1).first.map(String.init) ?? trimmed
            return "https://\(hostOnly)"
        }
        return nil
    }

    var isValid: Bool { normalizedOrigin != nil }

    /// Bare host, no scheme — safe to use in filenames and as a compact
    /// display label (a scheme contains "/" characters, which aren't
    /// valid in a filename).
    var displayHost: String {
        guard let origin = normalizedOrigin, let host = URL(string: origin)?.host else {
            return url
        }
        return host
    }
}

struct SitemapCheckResult: Codable, Hashable {
    let found: Bool
    let sitemapUrl: String?
    let pageCount: Int
    let urls: [String]
    let truncated: Bool

    /// Renders the flat URL list as an indented hierarchy, e.g.:
    /// example.com/
    ///   about/
    ///   blog/
    ///     first-post/
    var hierarchyText: String {
        SitemapHierarchy.render(urls: urls)
    }

    func textReport(domain: String) -> String {
        var lines: [String] = []
        lines.append("Sitemap for \(domain)")
        lines.append("Generated \(Date().formatted(date: .abbreviated, time: .standard))")
        if let sitemapUrl { lines.append("Source: \(sitemapUrl)") }
        lines.append("Pages found: \(pageCount)")
        if truncated {
            lines.append("Note: this sitemap is very large — results were truncated.")
        }
        lines.append("")
        lines.append(hierarchyText)
        return lines.joined(separator: "\n")
    }
}

struct SitemapResults {
    var config: SitemapConfig
    var result: SitemapCheckResult?
}

struct SitemapHistoryEntry: HistoryEntry {
    let id: UUID
    let url: String
    let timestamp: Date
    let passed: Bool
    let outputDirectoryPath: String?
    let result: SitemapCheckResult?

    init(id: UUID = UUID(), timestamp: Date = Date(), results: SitemapResults) {
        self.id = id
        self.url = results.config.normalizedOrigin ?? results.config.url
        self.timestamp = timestamp
        self.passed = true // informational tool — no pass/fail concept
        self.outputDirectoryPath = nil
        self.result = results.result
    }

    func toResults() -> SitemapResults {
        SitemapResults(config: SitemapConfig(url: url), result: result)
    }
}

/// Builds a simple indented-text hierarchy from a flat list of page URLs,
/// grouped by URL path segments.
enum SitemapHierarchy {
    private final class Node {
        var children: [String: Node] = [:]
    }

    static func render(urls: [String]) -> String {
        let root = Node()
        var rootLabel = "/"

        for urlString in urls {
            guard let url = URL(string: urlString) else { continue }
            if let host = url.host, rootLabel == "/" { rootLabel = host }

            let components = url.path.split(separator: "/").map(String.init)
            var current = root
            for component in components {
                if let existing = current.children[component] {
                    current = existing
                } else {
                    let node = Node()
                    current.children[component] = node
                    current = node
                }
            }
        }

        var lines: [String] = ["\(rootLabel)/"]
        appendChildren(of: root, depth: 1, into: &lines)
        return lines.joined(separator: "\n")
    }

    private static func appendChildren(of node: Node, depth: Int, into lines: inout [String]) {
        let sortedChildren = node.children.sorted { $0.key.localizedCaseInsensitiveCompare($1.key) == .orderedAscending }
        let indent = String(repeating: "  ", count: depth)
        for (name, child) in sortedChildren {
            let isDirectory = !child.children.isEmpty
            lines.append("\(indent)\(name)\(isDirectory ? "/" : "")")
            appendChildren(of: child, depth: depth + 1, into: &lines)
        }
    }
}
