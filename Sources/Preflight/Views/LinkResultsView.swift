import SwiftUI

struct LinkResultsView: View {
    let summary: LinkSummary

    private var brokenGroups: [(key: String, issues: [LinkIssue])] {
        let grouped = Dictionary(grouping: summary.broken) { $0.statusLabel }
        return grouped.sorted { $0.key < $1.key }.map { (key: $0.key, issues: $0.value) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            Text("Broken Links")
                .font(.title3.bold())

            summaryCounts

            if summary.broken.isEmpty {
                Label("No broken links found.", systemImage: "checkmark.circle.fill")
                    .foregroundStyle(.green)
            } else {
                VStack(alignment: .leading, spacing: 16) {
                    ForEach(brokenGroups, id: \.key) { group in
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Status \(group.key)")
                                .font(.headline)
                                .foregroundStyle(.red)
                            ForEach(group.issues) { issue in
                                BrokenLinkRow(issue: issue)
                            }
                        }
                    }
                }
            }

            if !summary.unverifiable.isEmpty {
                Divider()
                VStack(alignment: .leading, spacing: 8) {
                    Text("Unverifiable")
                        .font(.headline)
                    Text("These couldn't be checked automatically — open manually to confirm.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    ForEach(summary.unverifiable) { issue in
                        UnverifiableLinkRow(issue: issue)
                    }
                }
            }
        }
    }

    private var summaryCounts: some View {
        HStack(spacing: 24) {
            statTile(value: summary.pagesCrawled, label: "Pages Crawled")
            statTile(value: summary.linksChecked, label: "Links Checked")
            statTile(value: summary.broken.count, label: "Broken", tint: summary.broken.isEmpty ? .primary : .red)
            statTile(value: summary.unverifiable.count, label: "Unverifiable", tint: summary.unverifiable.isEmpty ? .primary : .orange)
        }
    }

    private func statTile(value: Int, label: String, tint: Color = .primary) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(value)")
                .font(.title2.weight(.semibold))
                .foregroundStyle(tint)
            Text(label)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }
}

private struct BrokenLinkRow: View {
    let issue: LinkIssue

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "xmark.octagon.fill")
                    .foregroundStyle(.red)
                VStack(alignment: .leading, spacing: 2) {
                    Text(issue.url)
                        .textSelection(.enabled)
                    if let error = issue.error {
                        Text(error)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    if !issue.foundOn.isEmpty {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Found on:")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            ForEach(issue.foundOn, id: \.self) { page in
                                Text(page)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .textSelection(.enabled)
                            }
                        }
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }
}

private struct UnverifiableLinkRow: View {
    let issue: LinkIssue

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "questionmark.circle.fill")
                .foregroundStyle(.orange)
            VStack(alignment: .leading, spacing: 2) {
                Text(issue.url)
                    .textSelection(.enabled)
                Text("Could not verify automatically — open manually to confirm.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 4)
    }
}
