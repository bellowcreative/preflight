import SwiftUI

struct TrackingCheckView: View {
    private enum Screen: Equatable {
        case form
        case results
        case history(UUID)
    }

    @State private var config = TrackingConfig(url: "")
    @State private var coordinator = TrackingCoordinator()
    @Environment(AppHistoryStores.self) private var historyStores
    @State private var screen: Screen = .form

    var body: some View {
        VStack(spacing: 0) {
            ToolHeaderBar(
                title: "Tracking & Pixel Lookup",
                entries: historyStores.tracking.entries,
                entryLabel: { "\($0.url) — \(Self.dateFormatter.string(from: $0.timestamp))" },
                onSelectEntry: { screen = .history($0.id) },
                onNewCheck: startNewCheck
            )
            Divider()
            ToolDescription(text: "Loads a page in a real browser and detects common analytics and ad-pixel scripts — Google Analytics, Tag Manager, Meta Pixel, and more — so you can confirm tracking made it over after launch.")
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
            if let entry = historyStores.tracking.entries.first(where: { $0.id == id }) {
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
            TrackingProgressView(coordinator: coordinator, onCancel: { coordinator.cancel() })
        } else if let results = coordinator.results, results.result != nil {
            resultsScroll(results)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let error = coordinator.errorMessage {
                    ErrorBanner(message: error)
                }
                TrackingFormView(config: $config, isRunning: coordinator.isRunning, onRun: startRun)
            }
        }
    }

    private func resultsScroll(_ results: TrackingResults) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                header(results)
                if let result = results.result {
                    TrackingResultDetail(result: result)
                }
            }
            .padding(24)
            .frame(maxWidth: 700, alignment: .leading)
        }
    }

    private func header(_ results: TrackingResults) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(results.config.url)
                .font(.title2.bold())
                .textSelection(.enabled)
            if let count = results.result?.found.count {
                Text(count == 1 ? "1 tracker detected" : "\(count) trackers detected")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func startRun() {
        coordinator.start(config: config)
        screen = .results
    }

    private func startNewCheck() {
        coordinator.reset()
        config = TrackingConfig(url: "")
        screen = .form
    }

    private func saveToHistoryIfNeeded() {
        guard coordinator.completedNormally, let results = coordinator.results else { return }
        historyStores.tracking.add(TrackingHistoryEntry(results: results))
    }

    private static let dateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateStyle = .medium
        f.timeStyle = .short
        return f
    }()
}

private struct TrackingFormView: View {
    @Binding var config: TrackingConfig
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

private struct TrackingProgressView: View {
    var coordinator: TrackingCoordinator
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
        case "loading_page": return "Loading page…"
        case "analyzing": return "Analyzing network activity…"
        default: return coordinator.isCancelling ? "Cancelling…" : "Running check…"
        }
    }
}

private struct TrackingResultDetail: View {
    let result: TrackingCheckResult

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let loadError = result.loadError {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(.orange)
                    Text("The page didn't fully load (\(loadError)) — results may be incomplete.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            if result.found.isEmpty {
                Label("No tracking or pixel scripts detected.", systemImage: "checkmark.circle.fill")
                    .foregroundStyle(.green)
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(result.found) { tracker in
                        HStack(alignment: .top, spacing: 8) {
                            Image(systemName: "checkmark.circle.fill")
                                .foregroundStyle(.green)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(tracker.name)
                                    .font(.subheadline.weight(.medium))
                                Text(tracker.detectedId ?? "ID not detected")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .textSelection(.enabled)
                                if let likelySource = tracker.likelySource {
                                    Text("Likely added via: \(likelySource)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                if let scriptPath = tracker.scriptPath {
                                    Text("Script path: \(scriptPath)")
                                        .font(.system(.caption, design: .monospaced))
                                        .foregroundStyle(.secondary)
                                        .textSelection(.enabled)
                                }
                                if tracker.likelySource == nil && tracker.scriptPath == nil {
                                    Text("Source not determined — likely added directly in theme code, via Google Tag Manager, or a method that isn't visible from the page.")
                                        .font(.caption2)
                                        .foregroundStyle(.tertiary)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
