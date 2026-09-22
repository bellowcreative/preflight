import Foundation
import Observation

/// Drives one Sitemap Lookup run: owns the SidecarRunner, translates its
/// event stream into UI-friendly published state, and captures the single
/// sitemap_result event once the check completes.
@Observable
final class SitemapCoordinator {
    private(set) var isRunning = false
    private(set) var isCancelling = false

    private(set) var currentStep: String?
    private(set) var logLines: [String] = []

    private(set) var results: SitemapResults?
    private(set) var errorMessage: String?
    private(set) var completedNormally = false

    private var runner: SidecarRunner?
    private var runTask: Task<Void, Never>?

    func start(config: SitemapConfig) {
        guard !isRunning, let origin = config.normalizedOrigin else { return }

        isRunning = true
        isCancelling = false
        errorMessage = nil
        completedNormally = false
        logLines = []
        currentStep = nil
        results = SitemapResults(config: config)

        let runner = SidecarRunner()
        self.runner = runner

        runTask = Task { [weak self] in
            guard let self else { return }
            do {
                for try await event in runner.run(url: origin, mode: .sitemap) {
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
            log("Looking up sitemap for \(event.url ?? "")")

        case .phase:
            currentStep = event.phase
            if let phase = event.phase { log(Self.logText(forPhase: phase)) }

        case .sitemapResult:
            let result = SitemapCheckResult(
                found: event.sitemapFound ?? false,
                sitemapUrl: event.sitemapUrl,
                pageCount: event.pageCount ?? 0,
                urls: event.urls ?? [],
                truncated: event.truncated ?? false
            )
            results?.result = result
            log(result.found ? "Found \(result.pageCount) page(s)." : "No sitemap found.")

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
        case "locating_sitemap": return "Locating sitemap…"
        case "parsing_sitemap": return "Parsing sitemap…"
        default: return phase.replacingOccurrences(of: "_", with: " ").capitalized + "…"
        }
    }
}
