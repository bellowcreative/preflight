import SwiftUI

struct SitemapCheckView: View {
    private enum Screen: Equatable {
        case form
        case results
        case history(UUID)
    }

    @State private var config = SitemapConfig(url: "")
    @State private var coordinator = SitemapCoordinator()
    @Environment(AppHistoryStores.self) private var historyStores
    @State private var screen: Screen = .form

    var body: some View {
        VStack(spacing: 0) {
            ToolHeaderBar(
                title: "Sitemap Lookup",
                entries: historyStores.sitemap.entries,
                entryLabel: { "\($0.url) — \(Self.dateFormatter.string(from: $0.timestamp))" },
                onSelectEntry: { screen = .history($0.id) },
                onNewCheck: startNewCheck
            )
            Divider()
            ToolDescription(text: "Finds a site's sitemap and shows the current page hierarchy — every page it declares, organized by URL structure.")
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
            if let entry = historyStores.sitemap.entries.first(where: { $0.id == id }) {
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
            SitemapProgressView(coordinator: coordinator, onCancel: { coordinator.cancel() })
        } else if let results = coordinator.results, results.result != nil {
            resultsScroll(results)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let error = coordinator.errorMessage {
                    ErrorBanner(message: error)
                }
                SitemapFormView(config: $config, isRunning: coordinator.isRunning, onRun: startRun)
            }
        }
    }

    private func resultsScroll(_ results: SitemapResults) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                header(results)
                if let result = results.result {
                    SitemapResultDetail(result: result)
                }
            }
            .padding(24)
            .frame(maxWidth: 900, alignment: .leading)
        }
    }

    private func header(_ results: SitemapResults) -> some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 2) {
                Text(results.config.normalizedOrigin ?? results.config.url)
                    .font(.title2.bold())
                    .textSelection(.enabled)
                if let result = results.result, result.found {
                    Text(result.pageCount == 1 ? "1 page found" : "\(result.pageCount) pages found")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer()
            if let result = results.result, result.found {
                Button("Download as .txt…") {
                    let domain = results.config.normalizedOrigin ?? results.config.url
                    let fileName = results.config.displayHost
                    FileExportService.saveText(result.textReport(domain: domain), suggestedName: "\(fileName)-sitemap.txt")
                }
            }
        }
    }

    private func startRun() {
        coordinator.start(config: config)
        screen = .results
    }

    private func startNewCheck() {
        coordinator.reset()
        config = SitemapConfig(url: "")
        screen = .form
    }

    private func saveToHistoryIfNeeded() {
        guard coordinator.completedNormally, let results = coordinator.results else { return }
        historyStores.sitemap.add(SitemapHistoryEntry(results: results))
    }

    private static let dateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateStyle = .medium
        f.timeStyle = .short
        return f
    }()
}

private struct SitemapFormView: View {
    @Binding var config: SitemapConfig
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

private struct SitemapProgressView: View {
    var coordinator: SitemapCoordinator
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
            Divider()
            VStack(alignment: .leading, spacing: 4) {
                ForEach(Array(coordinator.logLines.enumerated()), id: \.offset) { _, line in
                    Text(line)
                        .font(.system(.caption, design: .monospaced))
                        .foregroundStyle(.secondary)
                }
            }
            Spacer()
        }
        .padding(24)
    }

    private var headline: String {
        switch coordinator.currentStep {
        case "locating_sitemap": return "Locating sitemap…"
        case "parsing_sitemap": return "Parsing sitemap…"
        default: return coordinator.isCancelling ? "Cancelling…" : "Running check…"
        }
    }
}

private struct SitemapResultDetail: View {
    let result: SitemapCheckResult

    var body: some View {
        if !result.found {
            Label("No sitemap found at /sitemap.xml or via robots.txt.", systemImage: "questionmark.circle")
                .foregroundStyle(.secondary)
        } else {
            VStack(alignment: .leading, spacing: 12) {
                if let sitemapUrl = result.sitemapUrl {
                    Text("Source: \(sitemapUrl)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .textSelection(.enabled)
                }
                if result.truncated {
                    Label("This sitemap is very large — results were truncated.", systemImage: "exclamationmark.triangle.fill")
                        .font(.caption)
                        .foregroundStyle(.orange)
                }
                Text(result.hierarchyText)
                    .font(.system(.caption, design: .monospaced))
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}
