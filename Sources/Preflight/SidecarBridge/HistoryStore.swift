import Foundation
import Observation

/// Local run history for one tool, persisted as its own JSON file under
/// Application Support. Capped at `cap` entries (oldest evicted first);
/// eviction also deletes that entry's on-disk output directory, if any.
@Observable
final class HistoryStore<Entry: HistoryEntry> {
    private(set) var entries: [Entry] = []

    private let fileName: String
    private let cap: Int

    private var fileURL: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Preflight", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base.appendingPathComponent(fileName)
    }

    init(fileName: String, cap: Int = 10) {
        self.fileName = fileName
        self.cap = cap
        load()
    }

    func add(_ entry: Entry) {
        entries.insert(entry, at: 0)
        purgeIfNeeded()
        save()
    }

    func delete(_ entry: Entry) {
        entries.removeAll { $0.id == entry.id }
        deleteOutputDirectory(of: entry)
        save()
    }

    /// Removes every entry, deleting each one's on-disk output directory
    /// along the way.
    func clearAll() {
        for entry in entries {
            deleteOutputDirectory(of: entry)
        }
        entries = []
        save()
    }

    /// Inserts entries produced by a one-time migration without re-triggering
    /// eviction surprises — still respects the cap, oldest-first.
    func seed(_ migratedEntries: [Entry]) {
        guard !migratedEntries.isEmpty else { return }
        entries.append(contentsOf: migratedEntries)
        entries.sort { $0.timestamp > $1.timestamp }
        purgeIfNeeded()
        save()
    }

    private func purgeIfNeeded() {
        guard entries.count > cap else { return }
        for entry in entries.suffix(from: cap) {
            deleteOutputDirectory(of: entry)
        }
        entries = Array(entries.prefix(cap))
    }

    private func deleteOutputDirectory(of entry: Entry) {
        guard let path = entry.outputDirectoryPath else { return }
        try? FileManager.default.removeItem(atPath: path)
    }

    private func load() {
        guard let data = try? Data(contentsOf: fileURL) else { return }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        entries = (try? decoder.decode([Entry].self, from: data)) ?? []
    }

    private func save() {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        guard let data = try? encoder.encode(entries) else { return }
        try? data.write(to: fileURL, options: .atomic)
    }
}
