import SwiftUI

struct DNSCheckView: View {
    private enum Screen: Equatable {
        case form
        case results
        case history(UUID)
    }

    @State private var config = DNSConfig(domain: "")
    @State private var coordinator = DNSCoordinator()
    @Environment(AppHistoryStores.self) private var historyStores
    @State private var screen: Screen = .form

    var body: some View {
        VStack(spacing: 0) {
            ToolHeaderBar(
                title: "DNS & WHOIS Lookup",
                entries: historyStores.dns.entries,
                entryLabel: { "\($0.url) — \(Self.dateFormatter.string(from: $0.timestamp))" },
                onSelectEntry: { screen = .history($0.id) },
                onNewCheck: startNewCheck
            )
            Divider()
            ToolDescription(text: "Looks up all common DNS record types for a domain and, where available, its WHOIS registration details.")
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
            if let entry = historyStores.dns.entries.first(where: { $0.id == id }) {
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
            DNSProgressView(coordinator: coordinator, onCancel: { coordinator.cancel() })
        } else if let results = coordinator.results, results.result != nil {
            resultsScroll(results)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let error = coordinator.errorMessage {
                    ErrorBanner(message: error)
                }
                DNSFormView(config: $config, isRunning: coordinator.isRunning, onRun: startRun)
            }
        }
    }

    private func resultsScroll(_ results: DNSResults) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                header(results)
                if let result = results.result {
                    DNSRecordsSection(records: result.records)
                    WhoisSection(result: result)
                }
            }
            .padding(24)
            .frame(maxWidth: 700, alignment: .leading)
        }
    }

    private func header(_ results: DNSResults) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(results.config.normalizedHostname ?? results.config.domain)
                    .font(.title2.bold())
                    .textSelection(.enabled)
            }
            Spacer()
            if let result = results.result {
                Button("Download as .txt…") {
                    let domain = results.config.normalizedHostname ?? results.config.domain
                    FileExportService.saveText(result.textReport(domain: domain), suggestedName: "\(domain)-dns-whois.txt")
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
        config = DNSConfig(domain: "")
        screen = .form
    }

    private func saveToHistoryIfNeeded() {
        guard coordinator.completedNormally, let results = coordinator.results else { return }
        historyStores.dns.add(DNSHistoryEntry(results: results))
    }

    private static let dateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateStyle = .medium
        f.timeStyle = .short
        return f
    }()
}

private struct DNSFormView: View {
    @Binding var config: DNSConfig
    var isRunning: Bool
    var onRun: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Domain")
                        .font(.headline)
                    TextField("example.com", text: $config.domain)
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

private struct DNSProgressView: View {
    var coordinator: DNSCoordinator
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
        case "resolving_dns": return "Resolving DNS records…"
        case "looking_up_whois": return "Looking up WHOIS…"
        default: return coordinator.isCancelling ? "Cancelling…" : "Running check…"
        }
    }
}

private struct DNSRecordsSection: View {
    let records: DNSRecordSet

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("DNS Records").font(.headline)

            recordRow("A", values: records.a)
            recordRow("AAAA", values: records.aaaa)
            recordRow("CNAME", values: records.cname)
            recordRow("MX", values: records.mx.map { "\($0.priority) \($0.exchange)" })
            recordRow("NS", values: records.ns)
            recordRow("CAA", values: records.caa.map(\.displayValue))
            recordRow("SOA", values: records.soa.map { ["\($0.nsname) (serial \($0.serial))"] } ?? [])
            recordRow("TXT", values: records.txt, monospaceWrap: true)
        }
    }

    private func recordRow(_ label: String, values: [String], monospaceWrap: Bool = false) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text(label)
                .font(.system(.body, design: .monospaced).weight(.semibold))
                .foregroundStyle(.secondary)
                .frame(width: 56, alignment: .leading)
            if values.isEmpty {
                Text("None found")
                    .foregroundStyle(.tertiary)
            } else if monospaceWrap {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(values, id: \.self) { value in
                        Text(value)
                            .font(.system(.caption, design: .monospaced))
                            .textSelection(.enabled)
                    }
                }
            } else {
                Text(values.joined(separator: ", "))
                    .textSelection(.enabled)
            }
        }
    }
}

private struct WhoisSection: View {
    let result: DNSCheckResult
    @State private var showRawText = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("WHOIS").font(.headline)

            if let whois = result.whois {
                VStack(alignment: .leading, spacing: 8) {
                    field("Registrar", whois.parsed.registrar)
                    field("Registrant", displayRegistrant(whois.parsed))
                    field("Registrant Email", whois.parsed.registrantEmail)
                    field("Created", whois.parsed.creationDate)
                    field("Expires", whois.parsed.expirationDate)
                    field("Updated", whois.parsed.updatedDate)
                    if !whois.parsed.nameServers.isEmpty {
                        field("Name Servers", whois.parsed.nameServers.joined(separator: ", "))
                    }
                }

                DisclosureGroup("Raw WHOIS Response", isExpanded: $showRawText) {
                    Text(whois.rawText)
                        .font(.system(.caption, design: .monospaced))
                        .textSelection(.enabled)
                        .padding(.top, 6)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                Text(result.whoisUnavailableReason ?? "WHOIS lookup unavailable for this domain.")
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func displayRegistrant(_ parsed: WhoisParsed) -> String? {
        [parsed.registrantName, parsed.registrantOrganization]
            .compactMap { $0 }
            .joined(separator: " — ")
            .isEmpty ? nil : [parsed.registrantName, parsed.registrantOrganization].compactMap { $0 }.joined(separator: " — ")
    }

    private func field(_ label: String, _ value: String?) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Text(label)
                .foregroundStyle(.secondary)
                .frame(width: 130, alignment: .leading)
            Text(value ?? "—")
                .textSelection(.enabled)
        }
        .font(.subheadline)
    }
}
