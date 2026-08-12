import Foundation
import Observation

/// Drives one Cross Browser Check run: owns the SidecarRunner, translates
/// its event stream into UI-friendly published state, and accumulates
/// screenshots as they arrive.
@Observable
final class CrossBrowserCoordinator {
    private(set) var isRunning = false
    private(set) var isCancelling = false

    private(set) var currentEngine: String?
    private(set) var currentViewport: String?
    private(set) var logLines: [String] = []

    private(set) var results: CrossBrowserResults?
    private(set) var runOutputDirectory: URL?
    private(set) var errorMessage: String?
    private(set) var completedNormally = false

    private var runner: SidecarRunner?
    private var runTask: Task<Void, Never>?

    static var runsDirectory: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Preflight", isDirectory: true)
            .appendingPathComponent("CrossBrowserRuns", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }

    func start(config: CrossBrowserConfig) {
        guard !isRunning else { return }

        isRunning = true
        isCancelling = false
        errorMessage = nil
        completedNormally = false
        logLines = []
        currentEngine = nil
        currentViewport = nil
        results = CrossBrowserResults(config: config)

        let outDir = Self.runsDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        runOutputDirectory = outDir

        var extraArgs: [String] = []
        if config.desktopOnly { extraArgs.append("--desktop-only") }
        if config.mobileOnly { extraArgs.append("--mobile-only") }

        let runner = SidecarRunner()
        self.runner = runner

        runTask = Task { [weak self] in
            guard let self else { return }
            do {
                for try await event in runner.run(url: config.url, mode: .screenshots, extraArgs: extraArgs, outDir: outDir) {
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
        currentEngine = nil
        currentViewport = nil
        runOutputDirectory = nil
    }

    private func log(_ line: String) {
        logLines.append(line)
        if logLines.count > 500 { logLines.removeFirst(logLines.count - 500) }
    }

    private func handle(_ event: SidecarEvent) {
        switch event.type {
        case .runStart:
            log("Starting cross-browser check on \(event.url ?? "")")

        case .progress:
            currentEngine = event.engine
            currentViewport = event.viewport
            if let engine = event.engine, let viewport = event.viewport {
                log("Checking \(viewport) / \(engine)…")
            }

        case .screenshot:
            guard let engine = event.engine, let viewport = event.viewport, let path = event.screenshot else { return }
            let result = ScreenshotResult(
                engine: engine,
                viewport: viewport,
                httpStatus: event.httpStatus,
                status: event.status?.asString ?? "unknown",
                brokenImages: event.brokenImages ?? [],
                screenshotPath: path
            )
            results?.screenshots.append(result)
            log("✓ \(result.viewportDisplayName) / \(result.engineDisplayName) captured" + (result.hasWarnings ? " — warnings" : ""))

        case .engineLaunchFailed:
            log("⚠️ Could not launch \(event.engine ?? "engine"): \(event.message ?? "")")

        case .summary:
            log("Summary: \(event.screenshots?.flagged ?? 0) screenshot issue(s).")

        case .done:
            currentEngine = nil
            currentViewport = nil
            completedNormally = true
            log("Run complete.")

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
}
