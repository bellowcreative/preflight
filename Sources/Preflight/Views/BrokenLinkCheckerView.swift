import SwiftUI

struct BrokenLinkCheckerView: View {
    private enum Screen: Equatable {
        case form
        case results
        case history(UUID)
    }

    @State private var config = BrokenLinkConfig.makeDefault()
    @State private var coordinator = BrokenLinkCoordinator()
    @Environment(AppHistoryStores.self) private var historyStores
    @State private var screen: Screen = .form

    var body: some View {
        VStack(spacing: 0) {
            ToolHeaderBar(
                title: "Broken Link Checker",
                entries: historyStores.brokenLink.entries,
                entryLabel: { "\($0.url) — \(Self.dateFormatter.string(from: $0.timestamp))" },
                onSelectEntry: { screen = .history($0.id) },
                onNewCheck: startNewCheck
            )
            Divider()
            ToolDescription(text: "Crawls every page on the domain you enter and verifies each link it finds actually resolves — including links to other sites.")
            Divider()
            content
        }
        .onChange(of: coordinator.isRunning) { wasRunning, isRunning in
            guard wasRunning, !isRunning else { return }
            saveToHistoryIfNeeded()
        }
    }

    @ViewBuilder
    private var content: some View {
        switch screen {
        case .history(let id):
            if let entry = historyStores.brokenLink.entries.first(where: { $0.id == id }) {
                resultsScroll(entry.toResults())
            } else {
                Text("This run is no longer available.")
                    .foregroundStyle(.secondary)
                    .padding()
            }
        case .form, .results:
            liveContent
        }
    }

    @ViewBuilder
    private var liveContent: some View {
        if coordinator.isRunning || coordinator.isCancelling {
            BrokenLinkProgressView(coordinator: coordinator, onCancel: { coordinator.cancel() })
        } else if let results = coordinator.results, results.linkSummary != nil {
            resultsScroll(results)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let error = coordinator.errorMessage {
                    ErrorBanner(message: error)
                }
                BrokenLinkFormView(config: $config, isRunning: coordinator.isRunning, onRun: startRun)
            }
        }
    }

    private func resultsScroll(_ results: BrokenLinkResults) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                resultsHeader(results)
                if let summary = results.linkSummary {
                    LinkResultsView(summary: summary)
                }
            }
            .padding(24)
            .frame(maxWidth: 900, alignment: .leading)
        }
    }

    private func resultsHeader(_ results: BrokenLinkResults) -> some View {
        HStack(spacing: 8) {
            Image(systemName: results.isPassing ? "checkmark.seal.fill" : "exclamationmark.triangle.fill")
                .foregroundStyle(results.isPassing ? .green : .orange)
            VStack(alignment: .leading, spacing: 2) {
                Text(results.isPassing ? "All Clear" : "Flagged for Review")
                    .font(.title2.bold())
                Text(results.config.url)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .textSelection(.enabled)
            }
        }
    }

    private func startRun() {
        coordinator.start(config: config)
        screen = .results
    }

    private func startNewCheck() {
        coordinator.reset()
        config = BrokenLinkConfig.makeDefault()
        screen = .form
    }

    private func saveToHistoryIfNeeded() {
        guard coordinator.completedNormally, let results = coordinator.results else { return }
        historyStores.brokenLink.add(BrokenLinkHistoryEntry(results: results))
    }

    private static let dateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateStyle = .medium
        f.timeStyle = .short
        return f
    }()
}

private struct BrokenLinkFormView: View {
    @Binding var config: BrokenLinkConfig
    var isRunning: Bool
    var onRun: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("URL")
                        .font(.headline)
                    TextField("https://example.com", text: $config.url)
                        .textFieldStyle(.roundedBorder)
                        .disabled(isRunning)
                        .onSubmit { if config.isValid && !isRunning { onRun() } }
                }

                VStack(alignment: .leading, spacing: 6) {
                    Text("Max Pages to Crawl")
                        .font(.headline)
                    Stepper(value: $config.maxPages, in: 1...500, step: 10) {
                        Text("\(config.maxPages)").monospacedDigit()
                    }
                    .disabled(isRunning)
                    .frame(maxWidth: 200)
                }

                Button(action: onRun) {
                    Text("Run Check").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(isRunning || !config.isValid)
                .keyboardShortcut(.return, modifiers: .command)
            }
            .padding(24)
            .frame(maxWidth: 480, alignment: .leading)
        }
    }
}

private struct BrokenLinkProgressView: View {
    var coordinator: BrokenLinkCoordinator
    var onCancel: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                ProgressView().controlSize(.small)
                Text(headline).font(.headline)
                Spacer()
                Button(coordinator.isCancelling ? "Cancelling…" : "Cancel", action: onCancel)
                    .disabled(coordinator.isCancelling)
            }
            if let subtitle {
                Text(subtitle).font(.subheadline).foregroundStyle(.secondary)
            }
            if coordinator.currentPhase == "checking_links", coordinator.linkCheckedTotal > 0 {
                ProgressView(value: Double(coordinator.linkCheckedCount), total: Double(coordinator.linkCheckedTotal))
            }
            Divider()
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(coordinator.logLines.enumerated()), id: \.offset) { index, line in
                            Text(line)
                                .font(.system(.caption, design: .monospaced))
                                .foregroundStyle(.secondary)
                                .id(index)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .onChange(of: coordinator.logLines.count) {
                    if let last = coordinator.logLines.indices.last { proxy.scrollTo(last, anchor: .bottom) }
                }
            }
            .frame(maxHeight: .infinity)
        }
        .padding(24)
    }

    private var headline: String {
        switch coordinator.currentPhase {
        case "crawling": return "Crawling links…"
        case "checking_links": return "Checking links…"
        default: return coordinator.isCancelling ? "Cancelling…" : "Running check…"
        }
    }

    private var subtitle: String? {
        switch coordinator.currentPhase {
        case "crawling":
            guard let url = coordinator.currentCrawlURL else { return nil }
            return "\(coordinator.crawlVisited) page(s) visited — \(url)"
        case "checking_links":
            return "\(coordinator.linkCheckedCount) of \(coordinator.linkCheckedTotal) links checked"
        default:
            return nil
        }
    }
}
