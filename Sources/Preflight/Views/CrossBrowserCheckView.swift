import SwiftUI

struct CrossBrowserCheckView: View {
    private enum Screen: Equatable {
        case form
        case results
        case history(UUID)
    }

    @State private var config = CrossBrowserConfig.makeDefault()
    @State private var coordinator = CrossBrowserCoordinator()
    @Environment(AppHistoryStores.self) private var historyStores
    @State private var screen: Screen = .form
    @State private var viewingScreenshot: ScreenshotResult?

    var body: some View {
        VStack(spacing: 0) {
            if viewingScreenshot == nil {
                ToolHeaderBar(
                    title: "Cross Browser Check",
                    entries: historyStores.crossBrowser.entries,
                    entryLabel: { "\($0.url) — \(Self.dateFormatter.string(from: $0.timestamp))" },
                    onSelectEntry: { screen = .history($0.id) },
                    onNewCheck: startNewCheck
                )
                Divider()
                ToolDescription(text: "Captures full-page screenshots in Chrome, Firefox, and Safari at desktop, tablet, and mobile widths so you can compare how a page renders across all of them.")
                Divider()
            }
            content
        }
        .onChange(of: coordinator.isRunning) { wasRunning, isRunning in
            guard wasRunning, !isRunning else { return }
            saveToHistoryIfNeeded()
        }
    }

    @ViewBuilder
    private var content: some View {
        if let viewingScreenshot {
            ScreenshotInlineViewer(screenshot: viewingScreenshot, onBack: { self.viewingScreenshot = nil })
        } else {
            switch screen {
            case .history(let id):
                if let entry = historyStores.crossBrowser.entries.first(where: { $0.id == id }) {
                    ScrollView {
                        ScreenshotGridView(results: entry.toResults(), onOpenFullSize: { viewingScreenshot = $0 })
                            .padding(24)
                            .frame(maxWidth: 900, alignment: .leading)
                    }
                } else {
                    unavailableView
                }
            case .form, .results:
                liveContent
            }
        }
    }

    @ViewBuilder
    private var liveContent: some View {
        if coordinator.isRunning || coordinator.isCancelling {
            CrossBrowserProgressView(coordinator: coordinator, onCancel: { coordinator.cancel() })
        } else if let results = coordinator.results, !results.screenshots.isEmpty {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    resultsHeader(results)
                    ScreenshotGridView(results: results, onOpenFullSize: { viewingScreenshot = $0 })
                }
                .padding(24)
                .frame(maxWidth: 900, alignment: .leading)
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let error = coordinator.errorMessage {
                    ErrorBanner(message: error)
                }
                CrossBrowserFormView(config: $config, isRunning: coordinator.isRunning, onRun: startRun)
            }
        }
    }

    private func resultsHeader(_ results: CrossBrowserResults) -> some View {
        HStack {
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
            Spacer()
        }
    }

    private var unavailableView: some View {
        Text("This run is no longer available.")
            .foregroundStyle(.secondary)
            .padding()
    }

    private func startRun() {
        coordinator.start(config: config)
        screen = .results
    }

    private func startNewCheck() {
        coordinator.reset()
        config = CrossBrowserConfig.makeDefault()
        viewingScreenshot = nil
        screen = .form
    }

    private func saveToHistoryIfNeeded() {
        guard coordinator.completedNormally,
              let results = coordinator.results,
              let outputDirectory = coordinator.runOutputDirectory else { return }
        historyStores.crossBrowser.add(CrossBrowserHistoryEntry(outputDirectory: outputDirectory, results: results))
    }

    private static let dateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateStyle = .medium
        f.timeStyle = .short
        return f
    }()
}

private struct CrossBrowserFormView: View {
    @Binding var config: CrossBrowserConfig
    var isRunning: Bool
    var onRun: () -> Void

    /// Bridges the 3-way radio selection onto the existing desktopOnly /
    /// mobileOnly booleans so the underlying config/history model doesn't
    /// need to change. Neither flag set (the default) reads as "Both",
    /// which — same as today's default behavior — captures all three
    /// viewports (desktop, tablet, and mobile).
    private var viewportSelection: Binding<ViewportOption> {
        Binding(
            get: {
                if config.desktopOnly { return .desktop }
                if config.mobileOnly { return .mobile }
                return .both
            },
            set: { newValue in
                switch newValue {
                case .desktop:
                    config.desktopOnly = true
                    config.mobileOnly = false
                case .mobile:
                    config.desktopOnly = false
                    config.mobileOnly = true
                case .both:
                    config.desktopOnly = false
                    config.mobileOnly = false
                }
            }
        )
    }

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
                    Text("Viewports")
                        .font(.headline)
                    Picker("", selection: viewportSelection) {
                        ForEach(ViewportOption.allCases) { option in
                            Text(option.label).tag(option)
                        }
                    }
                    .pickerStyle(.radioGroup)
                    .labelsHidden()
                    .disabled(isRunning)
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

private struct CrossBrowserProgressView: View {
    var coordinator: CrossBrowserCoordinator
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
        if let engine = coordinator.currentEngine, let viewport = coordinator.currentViewport {
            return "Checking \(viewport.capitalized) / \(engineDisplayName(engine))"
        }
        return coordinator.isCancelling ? "Cancelling…" : "Capturing screenshots…"
    }

    private func engineDisplayName(_ engine: String) -> String {
        switch engine {
        case "chrome": return "Chrome"
        case "firefox": return "Firefox"
        case "safari": return "Safari"
        default: return engine.capitalized
        }
    }
}

struct ErrorBanner: View {
    let message: String

    var body: some View {
        Label(message, systemImage: "exclamationmark.triangle.fill")
            .foregroundStyle(.red)
            .padding()
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.red.opacity(0.08))
    }
}
