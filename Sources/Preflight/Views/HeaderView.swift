import SwiftUI

/// The full white Bellow logotype, used once in the left nav header. Fixed
/// white (not light/dark adaptive) per spec — the header strip behind it
/// carries its own dark background so it stays legible in either system
/// appearance.
struct BrandLogotype: View {
    var width: CGFloat = 100

    var body: some View {
        if let url = BrandAssets.logotypeWhiteURL, let nsImage = NSImage(contentsOfFile: url.path) {
            Image(nsImage: nsImage)
                .resizable()
                .aspectRatio(contentMode: .fit)
                .frame(width: width)
        }
    }
}

enum BrandAssets {
    static let logotypeWhiteURL: URL? = resolve(named: "logotype-dark") // white mark, for dark backgrounds

    private static func resolve(named name: String) -> URL? {
        if let resourceURL = Bundle.main.resourceURL {
            let candidate = resourceURL.appendingPathComponent("branding/\(name).svg")
            if FileManager.default.fileExists(atPath: candidate.path) { return candidate }
        }
        // Dev fallback when running via `swift run` (no app bundle).
        let thisFile = URL(fileURLWithPath: #filePath)
        let repoRoot = thisFile
            .deletingLastPathComponent() // Views
            .deletingLastPathComponent() // Preflight
            .deletingLastPathComponent() // Sources
            .deletingLastPathComponent() // repo root
        let candidate = repoRoot.appendingPathComponent("Branding/\(name).svg")
        return FileManager.default.fileExists(atPath: candidate.path) ? candidate : nil
    }
}
