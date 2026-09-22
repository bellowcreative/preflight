import Foundation

/// Which sidecar mode to invoke — corresponds 1:1 to Sidecar/run.js's
/// --mode= flag. Each tool always runs exactly one; there is no combined
/// "both" mode.
enum SidecarMode: String {
    case screenshots
    case links
    case security
    case dns
    case tracking
    case sitemap
}

enum SidecarError: LocalizedError {
    case nodeNotFound
    case sidecarScriptsNotFound

    var errorDescription: String? {
        switch self {
        case .nodeNotFound:
            return "Could not find a Node.js installation. Install Node (e.g. via Homebrew) and try again."
        case .sidecarScriptsNotFound:
            return "Could not locate the QA sidecar scripts bundled with Preflight."
        }
    }
}

/// Spawns the Node/Playwright sidecar (Sidecar/run.js) for a single run and
/// streams its newline-delimited JSON stdout as decoded SidecarEvents.
/// One SidecarRunner instance corresponds to one in-flight run.
final class SidecarRunner {
    private var process: Process?

    /// Runs the sidecar for a single URL in one mode. `extraArgs` carries
    /// mode-specific flags (--desktop-only, --max-pages=N, etc). `outDir`,
    /// when provided, is created and passed as --out-dir (only screenshots
    /// mode writes files). The returned stream yields one event per NDJSON
    /// line and finishes when the process exits. Call `cancel()` to
    /// terminate early.
    func run(url: String, mode: SidecarMode, extraArgs: [String] = [], outDir: URL? = nil) -> AsyncThrowingStream<SidecarEvent, Error> {
        AsyncThrowingStream { continuation in
            do {
                let nodePath = try Self.resolveNodePath()
                let sidecarDir = try Self.resolveSidecarDirectory()
                let runScript = sidecarDir.appendingPathComponent("run.js")

                var arguments = [runScript.path, url, "--mode=\(mode.rawValue)"]
                if let outDir {
                    try FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)
                    arguments.append("--out-dir=\(outDir.path)")
                }
                arguments.append(contentsOf: extraArgs)

                let process = Process()
                process.executableURL = URL(fileURLWithPath: nodePath)
                process.arguments = arguments
                process.currentDirectoryURL = sidecarDir

                let stdoutPipe = Pipe()
                let stderrPipe = Pipe()
                process.standardOutput = stdoutPipe
                process.standardError = stderrPipe

                var stdoutBuffer = Data()
                var stderrText = ""

                stdoutPipe.fileHandleForReading.readabilityHandler = { handle in
                    let chunk = handle.availableData
                    guard !chunk.isEmpty else { return }
                    stdoutBuffer.append(chunk)
                    while let newlineRange = stdoutBuffer.range(of: Data([0x0A])) {
                        let lineData = stdoutBuffer.subdata(in: stdoutBuffer.startIndex..<newlineRange.lowerBound)
                        stdoutBuffer.removeSubrange(stdoutBuffer.startIndex..<newlineRange.upperBound)
                        if let line = String(data: lineData, encoding: .utf8),
                           let event = SidecarEvent.parse(line: line) {
                            continuation.yield(event)
                        }
                    }
                }

                stderrPipe.fileHandleForReading.readabilityHandler = { handle in
                    let chunk = handle.availableData
                    guard !chunk.isEmpty else { return }
                    if let text = String(data: chunk, encoding: .utf8) {
                        stderrText += text
                    }
                }

                process.terminationHandler = { proc in
                    stdoutPipe.fileHandleForReading.readabilityHandler = nil
                    stderrPipe.fileHandleForReading.readabilityHandler = nil

                    // Drain any final partial line without a trailing newline.
                    if !stdoutBuffer.isEmpty,
                       let line = String(data: stdoutBuffer, encoding: .utf8),
                       let event = SidecarEvent.parse(line: line) {
                        continuation.yield(event)
                    }

                    let status = proc.terminationStatus
                    // 0 = pass, 1 = flagged, 130 = cancelled: all are normal
                    // completions the sidecar already reported via events.
                    if status == 0 || status == 1 || status == 130 {
                        continuation.finish()
                    } else {
                        let detail = stderrText.trimmingCharacters(in: .whitespacesAndNewlines)
                        let message = detail.isEmpty ? "Sidecar exited unexpectedly (code \(status))." : detail
                        continuation.finish(throwing: SidecarRunError.processFailed(message))
                    }
                }

                self.process = process
                try process.run()
            } catch {
                continuation.finish(throwing: error)
            }
        }
    }

    /// Sends SIGTERM; run.js closes browsers and exits with code 130.
    func cancel() {
        guard let process, process.isRunning else { return }
        process.interrupt() // SIGINT — run.js handles both SIGINT and SIGTERM identically
    }

    // MARK: - Path resolution

    private static let nodeCandidates = [
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        "/usr/bin/node",
    ]

    static func resolveNodePath() throws -> String {
        for candidate in nodeCandidates where FileManager.default.isExecutableFile(atPath: candidate) {
            return candidate
        }
        // GUI apps launched from Finder/Dock get a minimal PATH that usually
        // excludes Homebrew. Fall back to asking the user's login shell,
        // which sources their normal profile and knows where node lives.
        if let found = runLoginShell("command -v node")?.trimmingCharacters(in: .whitespacesAndNewlines),
           !found.isEmpty,
           FileManager.default.isExecutableFile(atPath: found) {
            return found
        }
        throw SidecarError.nodeNotFound
    }

    static func resolveSidecarDirectory() throws -> URL {
        if let resourceURL = Bundle.main.resourceURL {
            let candidate = resourceURL.appendingPathComponent("sidecar")
            if FileManager.default.fileExists(atPath: candidate.appendingPathComponent("run.js").path) {
                return candidate
            }
        }
        // Dev fallback when running via `swift run` (no app bundle): locate
        // the sidecar folder relative to this source file's known location.
        let thisFile = URL(fileURLWithPath: #filePath)
        let repoRoot = thisFile
            .deletingLastPathComponent() // SidecarBridge
            .deletingLastPathComponent() // Preflight
            .deletingLastPathComponent() // Sources
            .deletingLastPathComponent() // repo root
        let candidate = repoRoot.appendingPathComponent("Sidecar")
        if FileManager.default.fileExists(atPath: candidate.appendingPathComponent("run.js").path) {
            return candidate
        }
        throw SidecarError.sidecarScriptsNotFound
    }

    private static func runLoginShell(_ command: String) -> String? {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/zsh")
        process.arguments = ["-l", "-c", command]
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = Pipe()
        do {
            try process.run()
            process.waitUntilExit()
        } catch {
            return nil
        }
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        return String(data: data, encoding: .utf8)
    }
}

enum SidecarRunError: LocalizedError {
    case processFailed(String)

    var errorDescription: String? {
        switch self {
        case .processFailed(let message): return message
        }
    }
}
