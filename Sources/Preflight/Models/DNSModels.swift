import Foundation

struct DNSConfig {
    var domain: String

    /// Accepts a bare domain ("example.com") or a full URL and extracts
    /// just the hostname — DNS/WHOIS operate on the domain, not a path.
    var normalizedHostname: String? {
        let trimmed = domain.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        if let url = URL(string: trimmed), let host = url.host, url.scheme == "http" || url.scheme == "https" {
            return host
        }
        if !trimmed.contains(" "), trimmed.contains("."), !trimmed.hasPrefix(".") {
            // Strip any accidental path/query if typed without a scheme.
            if let slashIndex = trimmed.firstIndex(where: { $0 == "/" || $0 == "?" }) {
                return String(trimmed[trimmed.startIndex..<slashIndex])
            }
            return trimmed
        }
        return nil
    }

    var isValid: Bool { normalizedHostname != nil }
}

struct MXRecord: Codable, Hashable {
    let priority: Int
    let exchange: String
}

struct CAARecord: Codable, Hashable {
    let critical: Int
    let issue: String?
    let issuewild: String?
    let iodef: String?

    var displayValue: String {
        issue ?? issuewild ?? iodef ?? "(unknown)"
    }
}

struct SOARecord: Codable, Hashable {
    let nsname: String
    let hostmaster: String
    let serial: Int
    let refresh: Int
    let retry: Int
    let expire: Int
    let minttl: Int
}

struct DNSRecordSet: Codable, Hashable {
    let a: [String]
    let aaaa: [String]
    let cname: [String]
    let mx: [MXRecord]
    let txt: [String]
    let ns: [String]
    let caa: [CAARecord]
    let soa: SOARecord?
}

struct WhoisParsed: Codable, Hashable {
    let registrar: String?
    let registrantName: String?
    let registrantOrganization: String?
    let registrantEmail: String?
    let creationDate: String?
    let expirationDate: String?
    let updatedDate: String?
    let nameServers: [String]
}

struct WhoisResult: Codable, Hashable {
    let whoisServer: String
    let rawText: String
    let parsed: WhoisParsed
}

struct DNSCheckResult: Codable, Hashable {
    let records: DNSRecordSet
    var whois: WhoisResult?
    var whoisUnavailableReason: String?

    /// Plain-text report combining DNS records and WHOIS for the "Download
    /// as .txt" button.
    func textReport(domain: String) -> String {
        var lines: [String] = []
        lines.append("DNS & WHOIS Report for \(domain)")
        lines.append("Generated \(Date().formatted(date: .abbreviated, time: .standard))")
        lines.append("")
        lines.append("=== DNS Records ===")
        lines.append("")
        lines.append("A:     " + (records.a.isEmpty ? "(none)" : records.a.joined(separator: ", ")))
        lines.append("AAAA:  " + (records.aaaa.isEmpty ? "(none)" : records.aaaa.joined(separator: ", ")))
        lines.append("CNAME: " + (records.cname.isEmpty ? "(none)" : records.cname.joined(separator: ", ")))
        lines.append("MX:    " + (records.mx.isEmpty ? "(none)" : records.mx.map { "\($0.priority) \($0.exchange)" }.joined(separator: ", ")))
        lines.append("NS:    " + (records.ns.isEmpty ? "(none)" : records.ns.joined(separator: ", ")))
        lines.append("CAA:   " + (records.caa.isEmpty ? "(none)" : records.caa.map(\.displayValue).joined(separator: ", ")))
        if let soa = records.soa {
            lines.append("SOA:   \(soa.nsname) (serial \(soa.serial))")
        } else {
            lines.append("SOA:   (none)")
        }
        lines.append("TXT:")
        if records.txt.isEmpty {
            lines.append("  (none)")
        } else {
            for entry in records.txt { lines.append("  " + entry) }
        }
        lines.append("")
        lines.append("=== WHOIS ===")
        lines.append("")
        if let whois {
            lines.append("Server: \(whois.whoisServer)")
            lines.append("")
            if let v = whois.parsed.registrar { lines.append("Registrar: \(v)") }
            if let v = whois.parsed.registrantName { lines.append("Registrant Name: \(v)") }
            if let v = whois.parsed.registrantOrganization { lines.append("Registrant Organization: \(v)") }
            if let v = whois.parsed.registrantEmail { lines.append("Registrant Email: \(v)") }
            if let v = whois.parsed.creationDate { lines.append("Creation Date: \(v)") }
            if let v = whois.parsed.expirationDate { lines.append("Expiration Date: \(v)") }
            if let v = whois.parsed.updatedDate { lines.append("Updated Date: \(v)") }
            if !whois.parsed.nameServers.isEmpty {
                lines.append("Name Servers: \(whois.parsed.nameServers.joined(separator: ", "))")
            }
            lines.append("")
            lines.append("--- Raw WHOIS Response ---")
            lines.append(whois.rawText)
        } else {
            lines.append(whoisUnavailableReason ?? "WHOIS lookup unavailable for this domain.")
        }
        return lines.joined(separator: "\n")
    }
}

struct DNSResults {
    var config: DNSConfig
    var result: DNSCheckResult?
}

struct DNSHistoryEntry: HistoryEntry {
    let id: UUID
    let url: String
    let timestamp: Date
    let passed: Bool
    let outputDirectoryPath: String?
    let result: DNSCheckResult?

    init(id: UUID = UUID(), timestamp: Date = Date(), results: DNSResults) {
        self.id = id
        self.url = results.config.normalizedHostname ?? results.config.domain
        self.timestamp = timestamp
        self.passed = true // informational tool — no pass/fail concept
        self.outputDirectoryPath = nil
        self.result = results.result
    }

    func toResults() -> DNSResults {
        var results = DNSResults(config: DNSConfig(domain: url))
        results.result = result
        return results
    }
}
