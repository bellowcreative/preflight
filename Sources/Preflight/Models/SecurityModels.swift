import Foundation

struct SecurityConfig {
    var url: String

    var isValid: Bool {
        guard let parsed = URL(string: url.trimmingCharacters(in: .whitespacesAndNewlines)) else { return false }
        return parsed.scheme == "http" || parsed.scheme == "https"
    }
}

struct SecurityHeaderCheck: Codable, Hashable {
    let contentSecurityPolicy: Bool
    let xFrameOptions: Bool
    let xContentTypeOptions: Bool
    let strictTransportSecurity: Bool
    let referrerPolicy: Bool

    var items: [(name: String, present: Bool)] {
        [
            ("Content-Security-Policy", contentSecurityPolicy),
            ("Strict-Transport-Security", strictTransportSecurity),
            ("X-Frame-Options", xFrameOptions),
            ("X-Content-Type-Options", xContentTypeOptions),
            ("Referrer-Policy", referrerPolicy),
        ]
    }

    var presentCount: Int { items.filter(\.present).count }
    var totalCount: Int { items.count }
}

struct CertificateDetail: Codable, Hashable {
    let issuer: String?
    let subject: String?
    let validFrom: Date?
    let validTo: Date?
    let selfSigned: Bool
    let error: String?
}

struct SecurityCheckResult: Codable, Hashable {
    let httpsEnforced: Bool
    let httpsDetail: String?
    let certValid: Bool
    let certDetail: CertificateDetail?
    let mixedContent: [String]
    let headers: SecurityHeaderCheck?

    /// HTTPS/cert/mixed-content problems are real failures; missing headers
    /// are advisory only (plenty of legitimate sites lack some of them).
    var hasHardFailure: Bool { !httpsEnforced || !certValid || !mixedContent.isEmpty }
}

struct SecurityResults {
    var config: SecurityConfig
    var result: SecurityCheckResult?

    var isPassing: Bool { !(result?.hasHardFailure ?? false) }
}

struct SecurityHistoryEntry: HistoryEntry {
    let id: UUID
    let url: String
    let timestamp: Date
    let passed: Bool
    let outputDirectoryPath: String?
    let result: SecurityCheckResult?

    init(id: UUID = UUID(), timestamp: Date = Date(), results: SecurityResults) {
        self.id = id
        self.url = results.config.url
        self.timestamp = timestamp
        self.passed = results.isPassing
        self.outputDirectoryPath = nil
        self.result = results.result
    }

    init(id: UUID = UUID(), url: String, timestamp: Date, passed: Bool, result: SecurityCheckResult?) {
        self.id = id
        self.url = url
        self.timestamp = timestamp
        self.passed = passed
        self.outputDirectoryPath = nil
        self.result = result
    }

    func toResults() -> SecurityResults {
        SecurityResults(config: SecurityConfig(url: url), result: result)
    }
}
