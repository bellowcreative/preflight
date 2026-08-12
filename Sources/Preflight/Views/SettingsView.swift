import SwiftUI

struct SettingsView: View {
    @Environment(AppHistoryStores.self) private var historyStores

    @AppStorage(AppSettings.Keys.defaultViewport) private var defaultViewportRaw = ViewportOption.both.rawValue
    @AppStorage(AppSettings.Keys.defaultMaxPages) private var defaultMaxPages = 50

    @State private var confirmingClearHistory = false
    @State private var confirmingDeleteFiles = false
    @State private var confirmationMessage: String?

    var body: some View {
        TabView {
            defaultsTab
                .tabItem { Label("Defaults", systemImage: "slider.horizontal.3") }

            dataTab
                .tabItem { Label("Data", systemImage: "trash") }
        }
        .frame(width: 480, height: 360)
        .alert("Clear All History?", isPresented: $confirmingClearHistory) {
            Button("Cancel", role: .cancel) {}
            Button("Clear History", role: .destructive) { clearAllHistory() }
        } message: {
            Text("This removes every saved run across all 5 tools, including any screenshots those runs reference. This cannot be undone.")
        }
        .alert("Delete All Generated Files?", isPresented: $confirmingDeleteFiles) {
            Button("Cancel", role: .cancel) {}
            Button("Delete Files", role: .destructive) { deleteAllGeneratedFiles() }
        } message: {
            Text("This permanently deletes every screenshot PreFlight has saved to disk — including any left behind by cancelled or unsaved runs — and clears Cross Browser Check history. This cannot be undone.")
        }
        .alert("Done", isPresented: Binding(get: { confirmationMessage != nil }, set: { if !$0 { confirmationMessage = nil } })) {
            Button("OK") { confirmationMessage = nil }
        } message: {
            Text(confirmationMessage ?? "")
        }
    }

    private var defaultsTab: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Cross Browser Check")
                        .font(.headline)
                    Text("Default viewports")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    Picker("", selection: $defaultViewportRaw) {
                        ForEach(ViewportOption.allCases) { option in
                            Text(option.label).tag(option.rawValue)
                        }
                    }
                    .pickerStyle(.radioGroup)
                    .labelsHidden()
                }

                VStack(alignment: .leading, spacing: 8) {
                    Text("Broken Link Checker")
                        .font(.headline)
                    Stepper(value: $defaultMaxPages, in: 1...500, step: 10) {
                        Text("Default max pages to crawl: \(defaultMaxPages)")
                    }
                }

                Text("Security & SSL Scan, DNS & WHOIS Lookup, and Tracking & Pixel Lookup don't have run-time options to default yet — each just takes a URL.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(24)
        }
    }

    private var dataTab: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 6) {
                    Button("Clear All History…", role: .destructive) { confirmingClearHistory = true }
                    Text("Removes every saved run across all 5 tools, including the screenshots they reference.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                VStack(alignment: .leading, spacing: 6) {
                    Button("Delete All Generated Files…", role: .destructive) { confirmingDeleteFiles = true }
                    Text("Deletes every screenshot PreFlight has saved to disk, including ones no longer tied to a saved run.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(24)
        }
    }

    private func clearAllHistory() {
        historyStores.clearAll()
        confirmationMessage = "History cleared across all tools."
    }

    private func deleteAllGeneratedFiles() {
        historyStores.crossBrowser.clearAll()
        try? FileManager.default.removeItem(at: CrossBrowserCoordinator.runsDirectory)
        confirmationMessage = "All generated files have been deleted."
    }
}
