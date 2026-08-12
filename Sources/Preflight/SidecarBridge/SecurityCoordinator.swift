import Foundation
import Observation

/// Drives one Security & SSL Check run: owns the SidecarRunner, translates
/// its event stream into UI-friendly published state, and captures the
/// single security_result event once the check completes.
@Observable
final class SecurityCoordinator {
    private(set) var isRunning = false
    private(set) var isCancelling = false

    private(set) var currentStep: String?
    private(set) var logLines: [String] = []

    private(set) var results: SecurityResults?
    private(set) var errorMessage: String?
    private(set) var completedNormally = false

    private var runner: SidecarRunner?
    private var runTask: Task<Void, Never>?

    func start(config: SecurityConfig) {
        guard !isRunning else { return }

        isRunning = true
        isCancelling = false
        errorMessage = nil
        completedNormally = false
        logLines = []
        currentStep = nil
        results = SecurityResults(config: config)

        let runner = SidecarRunner()
        self.runner = runner

        runTask = Task { [weak self] in
            guard let self else { return }
            do {
                for try await event in runner.run(url: config.url, mode: .security) {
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
            log("Starting security check on \(event.url ?? "")")

        case .phase:
            currentStep = event.phase
            if let phase = event.phase { log(Self.logText(forPhase: phase)) }

        case .securityResult:
            let result = SecurityCheckResult(
                httpsEnforced: event.httpsEnforced ?? false,
                httpsDetail: event.httpsDetail,
                certValid: event.certValid ?? false,
                certDetail: event.certDetail,
                mixedContent: event.mixedContent ?? [],
                headers: event.headers
            )
            results?.result = result
            log("Security check complete.")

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
        case "checking_https": return "Checking HTTPS enforcement…"
        case "checking_certificate": return "Checking SSL certificate…"
        case "checking_headers": return "Checking security headers…"
        case "checking_mixed_content": return "Checking for mixed content…"
        default: return phase.replacingOccurrences(of: "_", with: " ").capitalized + "…"
        }
    }
}
