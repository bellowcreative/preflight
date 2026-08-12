import Foundation
import Observation

/// Drives one DNS & WHOIS Check run: owns the SidecarRunner, translates its
/// event stream into UI-friendly published state, and assembles the DNS
/// record set + WHOIS result as they arrive.
@Observable
final class DNSCoordinator {
    private(set) var isRunning = false
    private(set) var isCancelling = false

    private(set) var currentStep: String?
    private(set) var logLines: [String] = []

    private(set) var results: DNSResults?
    private(set) var errorMessage: String?
    private(set) var completedNormally = false

    private var runner: SidecarRunner?
    private var runTask: Task<Void, Never>?

    func start(config: DNSConfig) {
        guard !isRunning, let hostname = config.normalizedHostname else { return }

        isRunning = true
        isCancelling = false
        errorMessage = nil
        completedNormally = false
        logLines = []
        currentStep = nil
        results = DNSResults(config: config)

        let runner = SidecarRunner()
        self.runner = runner

        runTask = Task { [weak self] in
            guard let self else { return }
            do {
                for try await event in runner.run(url: hostname, mode: .dns) {
                    self.handle(event)
                }
            } catch {
                self.errorMessage = error.localizedDescription
                self.log("Error: \(error.localizedDescription)")
            }
            self.isRunning = false
            self.isCancelling = false
        }
    }

    func cancel() {
        guard isRunning, !isCancelling else { return }
        isCancelling = true
        runner?.cancel()
    }

    /// Clears the last run's results. No-ops while a run is in flight.
    func reset() {
        guard !isRunning else { return }
        results = nil
        errorMessage = nil
        completedNormally = false
        logLines = []
        currentStep = nil
    }

    private func log(_ line: String) {
        logLines.append(line)
        if logLines.count > 500 { logLines.removeFirst(logLines.count - 500) }
    }

    private func handle(_ event: SidecarEvent) {
        switch event.type {
        case .runStart:
            log("Looking up \(event.url ?? "")")

        case .phase:
            currentStep = event.phase
            if let phase = event.phase { log(Self.logText(forPhase: phase)) }

        case .dnsRecords:
            guard let records = event.records else { return }
            if results?.result == nil {
                results?.result = DNSCheckResult(records: records)
            }
            log("DNS records resolved.")

        case .whoisResult:
            guard let server = event.whoisServer, let rawText = event.rawText, let parsed = event.parsed else { return }
            results?.result?.whois = WhoisResult(whoisServer: server, rawText: rawText, parsed: parsed)
            log("WHOIS record found via \(server).")

        case .whoisUnavailable:
            results?.result?.whoisUnavailableReason = event.message
            log("WHOIS unavailable: \(event.message ?? "unknown reason")")

        case .done:
            currentStep = nil
            completedNormally = true

        case .error:
            errorMessage = event.message
            log("Error: \(event.message ?? "unknown error")")

        case .cancelling:
            log("Cancelling…")

        case .cancelled:
            log("Run cancelled.")

        default:
            break
        }
    }

    private static func logText(forPhase phase: String) -> String {
        switch phase {
        case "resolving_dns": return "Resolving DNS records…"
        case "looking_up_whois": return "Looking up WHOIS…"
        default: return phase.replacingOccurrences(of: "_", with: " ").capitalized + "…"
        }
    }
}
