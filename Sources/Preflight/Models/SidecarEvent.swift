import Foundation

/// A JSON value that may arrive as either a string or a number, depending on
/// event type (the sidecar's "status" key is a human string like "ok" on
/// screenshot events, but a numeric HTTP status on link events).
enum FlexValue: Decodable {
    case string(String)
    case int(Int)

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let intVal = try? container.decode(Int.self) {
            self = .int(intVal)
        } else {
            self = .string(try container.decode(String.self))
        }
    }

    var asString: String? {
        switch self {
        case .string(let s): return s
        case .int(let i): return String(i)
        }
    }

    var asInt: Int? {
        if case .int(let i) = self { return i }
        return nil
    }
}

struct SummaryScreenshots: Decodable {
    let total: Int
    let flagged: Int
}

struct SummaryLinks: Decodable {
    let pagesCrawled: Int
    let linksChecked: Int
    let broken: Int
    let unverifiable: Int
}

/// One line of NDJSON emitted by Sidecar/run.js. Fields are optional because
/// each event type only populates a subset; see Sidecar/run.js for the
/// authoritative event vocabulary.
struct SidecarEvent: Decodable {
    enum EventType: String, Decodable {
        case runStart = "run_start"
        case progress
        case screenshot
        case engineLaunchFailed = "engine_launch_failed"
        case phase
        case crawlProgress = "crawl_progress"
        case linkCheckProgress = "link_check_progress"
        case brokenLink = "broken_link"
        case unverifiableLink = "unverifiable_link"
        case securityResult = "security_result"
        case dnsRecords = "dns_records"
        case whoisResult = "whois_result"
        case whoisUnavailable = "whois_unavailable"
        case trackingResult = "tracking_result"
        case sitemapResult = "sitemap_result"
        case summary
        case done
        case error
        case cancelling
        case cancelled
    }

    let type: EventType

    // run_start
    let url: String?
    let mode: String?
    let desktopOnly: Bool?
    let mobileOnly: Bool?
    let maxPages: Int?

    // progress / screenshot / engine_launch_failed
    let engine: String?
    let viewport: String?
    let phase: String?

    // screenshot
    let httpStatus: Int?
    let status: FlexValue?
    let brokenImages: [String]?
    let screenshot: String?

    // engine_launch_failed / error
    let message: String?

    // crawl_progress
    let visited: Int?
    let queued: Int?

    // link_check_progress
    let checked: Int?
    let total: Int?

    // broken_link / unverifiable_link
    let error: String?
    let foundOn: [String]?

    // security_result
    let httpsEnforced: Bool?
    let httpsDetail: String?
    let certValid: Bool?
    let certDetail: CertificateDetail?
    let mixedContent: [String]?
    let headers: SecurityHeaderCheck?

    // dns_records
    let records: DNSRecordSet?

    // whois_result
    let whoisServer: String?
    let rawText: String?
    let parsed: WhoisParsed?

    // tracking_result
    let found: [DetectedTracker]?
    let loadError: String?

    // sitemap_result
    let sitemapFound: Bool?
    let sitemapUrl: String?
    let pageCount: Int?
    let urls: [String]?
    let truncated: Bool?

    // summary
    let screenshots: SummaryScreenshots?
    let links: SummaryLinks?

    // done
    let exitCode: Int?

    private enum CodingKeys: String, CodingKey {
        case type, url, mode, desktopOnly, mobileOnly, maxPages, engine, viewport, phase,
             httpStatus, status, brokenImages, screenshot, message,
             visited, queued, checked, total, error, foundOn,
             httpsEnforced, httpsDetail, certValid, certDetail, mixedContent, headers,
             records, whoisServer, rawText, parsed, found, loadError,
             sitemapFound, sitemapUrl, pageCount, urls, truncated,
             screenshots, links, exitCode
    }

    /// Parses one line of NDJSON. Returns nil for blank lines or lines that
    /// aren't valid events (defensive against stray stdout noise).
    static func parse(line: String) -> SidecarEvent? {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let data = trimmed.data(using: .utf8) else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(SidecarEvent.self, from: data)
    }
}
