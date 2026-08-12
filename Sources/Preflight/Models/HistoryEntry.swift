import Foundation

/// Common shape for a saved past run of any tool. Each tool has its own
/// concrete entry type (different result shapes) but they all share enough
/// to be stored/capped/purged by one generic HistoryStore.
protocol HistoryEntry: Identifiable, Codable {
    var id: UUID { get }
    var url: String { get }
    var timestamp: Date { get }
    var passed: Bool { get }
    /// Directory holding files this run produced on disk (e.g. screenshots),
    /// deleted when the entry is purged. Nil for tools that write nothing.
    var outputDirectoryPath: String? { get }
}
