import Foundation
import Observation

/// Drives one Broken Link Checker run: owns the SidecarRunner, translates
/// its event stream into UI-friendly published state, and accumulates the
/// crawl/link results as they arrive.
@Observable
final class BrokenLinkCoordinator {
    private(set) var isRunning = false
    private(set) var isCancelling = false

    private(set) var currentPhase: String?
    private(set) var currentCrawlURL: String?
    private(set) var crawlVisited = 0
    private(set) var crawlQueued = 0
    private(set) var linkCheckedCount = 0
    private(set) var linkCheckedTotal = 0
    private(set) var logLines: [String] = []

    private(set) var results: BrokenLinkResults?
    private(set) var errorMessage: String?
    private(set) var completedNormally = false

    private var runner: SidecarRunner?
    private var runTask: Task<Void, Never>?

    func start(config: BrokenLinkConfig) {
        guard !isRunning else { return }

        isRunning = true
        isCancelling = false
        errorMessage = nil
        completedNormally = false
        logLines = []
        currentPhase = nil
        currentCrawlURL = nil
        crawlVisited = 0
        crawlQueued = 0
        linkCheckedCount = 0
        linkCheckedTotal = 0
        results = BrokenLinkResults(config: config)

        let runner = SidecarRunner()
        self.runner = runner

        runTask = Task { [weak self] in
            guard let self else { return }
            do {
                for try await event in runner.run(url: config.url, mode: .links, extraArgs: ["--max-pages=\(config.maxPages)"]) {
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
        currentPhase = nil
        currentCrawlURL = nil
        crawlVisited = 0
        crawlQueued = 0
        linkCheckedCount = 0
        linkCheckedTotal = 0
    }

    private func log(_ line: String) {
        logLines.append(line)
        if logLines.count > 500 { logLines.removeFirst(logLines.count - 500) }
    }

    private func ensureLinkSummary() {
        if results?.linkSummary == nil { results?.linkSummary = LinkSummary() }
    }

    private func handle(_ event: SidecarEvent) {
        switch event.type {
        case .runStart:
            log("Starting link check on \(event.url ?? "")")

        case .phase:
            currentPhase = event.phase
            if event.phase == "crawling" {
                log("Crawling links (max \(event.maxPages ?? 0) pages)…")
            } else if event.phase == "checking_links" {
                linkCheckedTotal = event.total ?? 0
                log("Checking \(event.total ?? 0) links…")
            }

        case .crawlProgress:
            currentCrawlURL = event.url
            crawlVisited = event.visited ?? crawlVisited
            crawlQueued = event.queued ?? crawlQueued

        case .linkCheckProgress:
            linkCheckedCount = event.checked ?? linkCheckedCount
            linkCheckedTotal = event.total ?? linkCheckedTotal

        case .brokenLink:
            let issue = LinkIssue(url: event.url ?? "", status: event.status?.asInt, error: event.error, foundOn: event.foundOn ?? [])
            ensureLinkSummary()
            results?.linkSummary?.broken.append(issue)

        case .unverifiableLink:
            let issue = LinkIssue(url: event.url ?? "", status: event.status?.asInt, error: event.error, foundOn: event.foundOn ?? [])
            ensureLinkSummary()
            results?.linkSummary?.unverifiable.append(issue)

        case .summary:
            if let linksSummary = event.links {
                ensureLinkSummary()
                results?.linkSummary?.pagesCrawled = linksSummary.pagesCrawled
                results?.linkSummary?.linksChecked = linksSummary.linksChecked
            }
            log("Summary: \(event.links?.broken ?? 0) broken link(s).")

        case .done:
            currentPhase = nil
            currentCrawlURL = nil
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
