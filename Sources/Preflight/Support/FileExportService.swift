import AppKit

/// Thin wrapper around NSOpenPanel/NSSavePanel for exporting screenshots.
enum FileExportService {
    static func chooseDestinationFolder(prompt: String = "Choose Folder") -> URL? {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        panel.allowsMultipleSelection = false
        panel.prompt = prompt
        return panel.runModal() == .OK ? panel.url : nil
    }

    static func saveFile(suggestedName: String, sourcePath: String) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedName
        guard panel.runModal() == .OK, let destination = panel.url else { return }
        try? FileManager.default.removeItem(at: destination)
        try? FileManager.default.copyItem(at: URL(fileURLWithPath: sourcePath), to: destination)
    }

    /// Copies every screenshot into `destination`, keeping the existing
    /// {viewport}-{engine}.png filenames.
    static func downloadAll(_ screenshots: [ScreenshotResult], to destination: URL) {
        for screenshot in screenshots {
            let source = URL(fileURLWithPath: screenshot.screenshotPath)
            let target = destination.appendingPathComponent(source.lastPathComponent)
            try? FileManager.default.removeItem(at: target)
            try? FileManager.default.copyItem(at: source, to: target)
        }
    }

    static func revealInFinder(_ path: String) {
        NSWorkspace.shared.selectFile(path, inFileViewerRootedAtPath: "")
    }

    /// Writes generated text (not an existing file) to a location the user
    /// picks — used for the DNS/WHOIS "Download as .txt" report.
    static func saveText(_ text: String, suggestedName: String) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedName
        guard panel.runModal() == .OK, let destination = panel.url else { return }
        try? text.write(to: destination, atomically: true, encoding: .utf8)
    }
}
