import SwiftUI

/// Title + history menu + "New Check" button, shared across all tools.
struct ToolHeaderBar<Entry: HistoryEntry>: View {
    let title: String
    let entries: [Entry]
    let entryLabel: (Entry) -> String
    let onSelectEntry: (Entry) -> Void
    let onNewCheck: () -> Void

    var body: some View {
        HStack {
            Text(title)
                .font(.title2.bold())
            Spacer()
            if !entries.isEmpty {
                Menu {
                    ForEach(entries) { entry in
                        Button(entryLabel(entry)) { onSelectEntry(entry) }
                    }
                } label: {
                    Label("History", systemImage: "clock.arrow.circlepath")
                }
                .menuIndicator(.hidden)
                .fixedSize()
            }
            Button(action: onNewCheck) {
                Label("New Check", systemImage: "plus")
            }
        }
        .padding()
    }
}

/// One-sentence explainer shown below the header divider, above a tool's
/// content — its own section rather than crowding the title/button row.
struct ToolDescription: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.subheadline)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal)
            .padding(.vertical, 12)
    }
}
