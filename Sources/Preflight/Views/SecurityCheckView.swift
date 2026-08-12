import SwiftUI

struct SecurityCheckView: View {
    private enum Screen: Equatable {
        case form
        case results
        case history(UUID)
    }

    @State private var config = SecurityConfig(url: "")
    @State private var coordinator = SecurityCoordinator()
    @Environment(AppHistoryStores.self) private var historyStores
    @State private var screen: Screen = .form

    var body: some View {
        VStack(spacing: 0) {
            ToolHeaderBar(
                title: "Security & SSL Scan",
                entries: historyStores.security.entries,
                entryLabel: { "\($0.url) — \(Self.dateFormatter.string(from: $0.timestamp))" },
                onSelectEntry: { screen = .history($0.id) },
                onNewCheck: startNewCheck
            )
            Divider()
            ToolDescription(text: "Checks HTTPS enforcement, SSL certificate validity, mixed content, and common security response headers for a URL.")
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
            if let entry = historyStores.security.entries.first(where: { $0.id == id }) {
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
            SecurityProgressView(coordinator: coordinator, onCancel: { coordinator.cancel() })
        } else if let results = coordinator.results, results.result != nil {
            resultsScroll(results)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let error = coordinator.errorMessage {
                    ErrorBanner(message: error)
                }
                SecurityFormView(config: $config, isRunning: coordinator.isRunning, onRun: startRun)
            }
        }
    }

    private func resultsScroll(_ results: SecurityResults) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                resultsHeader(results)
                if let result = results.result {
                    SecurityResultDetail(result: result)
                }
            }
            .padding(24)
            .frame(maxWidth: 700, alignment: .leading)
        }
    }

    private func resultsHeader(_ results: SecurityResults) -> some View {
        HStack(spacing: 8) {
            Image(systemName: results.isPassing ? "checkmark.seal.fill" : "exclamationmark.triangle.fill")
                .foregroundStyle(results.isPassing ? .green : .red)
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
        config = SecurityConfig(url: "")
        screen = .form
    }

    private func saveToHistoryIfNeeded() {
        guard coordinator.completedNormally, let results = coordinator.results else { return }
        historyStores.security.add(SecurityHistoryEntry(results: results))
    }

    private static let dateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateStyle = .medium
        f.timeStyle = .short
        return f
    }()
}

private struct SecurityFormView: View {
    @Binding var config: SecurityConfig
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

private struct SecurityProgressView: View {
    var coordinator: SecurityCoordinator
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
        case "checking_https": return "Checking HTTPS enforcement…"
        case "checking_certificate": return "Checking SSL certificate…"
        case "checking_headers": return "Checking security headers…"
        case "checking_mixed_content": return "Checking for mixed content…"
        default: return coordinator.isCancelling ? "Cancelling…" : "Running security check…"
        }
    }
}

private struct SecurityResultDetail: View {
    let result: SecurityCheckResult

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 12) {
                Text("Failures").font(.headline)
                findingRow(
                    ok: result.httpsEnforced,
                    title: "HTTPS Enforced",
                    detail: result.httpsDetail ?? (result.httpsEnforced ? "Plain HTTP redirects to HTTPS." : "Plain HTTP is not redirected to HTTPS.")
                )
                findingRow(
                    ok: result.certValid,
                    title: "SSL Certificate Valid",
                    detail: certDetailText
                )
                findingRow(
                    ok: result.mixedContent.isEmpty,
                    title: "No Mixed Content",
                    detail: result.mixedContent.isEmpty ? "No insecure (http://) resources loaded on this page." : "\(result.mixedContent.count) insecure resource(s) loaded on this https:// page."
                )
                if !result.mixedContent.isEmpty {
                    VStack(alignment: .leading, spacing: 2) {
                        ForEach(result.mixedContent, id: \.self) { url in
                            Text(url)
                                .font(.system(.caption, design: .monospaced))
                                .foregroundStyle(.secondary)
                                .textSelection(.enabled)
                        }
                    }
                    .padding(.leading, 28)
                }
            }

            if let headers = result.headers {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: "info.circle")
                            .foregroundStyle(.secondary)
                        Text("Advisory — informational only. Plenty of legitimate sites lack some of these; missing headers are not treated as failures.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Text("Security Headers").font(.headline)
                    ForEach(headers.items, id: \.name) { item in
                        HStack(spacing: 8) {
                            Image(systemName: item.present ? "checkmark.circle" : "minus.circle")
                                .foregroundStyle(item.present ? .green : .secondary)
                            Text(item.name)
                            Spacer()
                            Text(item.present ? "Present" : "Missing")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }

    private var certDetailText: String {
        guard let detail = result.certDetail else { return result.certValid ? "Certificate is valid." : "Certificate could not be verified." }
        if let error = detail.error { return error }
        var parts: [String] = []
        if let issuer = detail.issuer { parts.append("Issued by \(issuer)") }
        if let validTo = detail.validTo {
            parts.append("expires \(validTo.formatted(date: .abbreviated, time: .omitted))")
        }
        return parts.isEmpty ? "Certificate is valid." : parts.joined(separator: ", ")
    }

    private func findingRow(ok: Bool, title: String, detail: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: ok ? "checkmark.circle.fill" : "xmark.octagon.fill")
                .foregroundStyle(ok ? .green : .red)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline.weight(.medium))
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .textSelection(.enabled)
            }
        }
    }
}
