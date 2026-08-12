import SwiftUI

/// Full-page screenshot viewer shown inline in the main pane (not a
/// separate window) — scrolls the full captured page right where the user
/// clicked the thumbnail.
struct ScreenshotInlineViewer: View {
    let screenshot: ScreenshotResult
    let onBack: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button(action: onBack) {
                    Label("Screenshots", systemImage: "chevron.left")
                }
                .buttonStyle(.plain)
                .foregroundStyle(.tint)

                Spacer()
                Text("\(screenshot.viewportDisplayName) · \(screenshot.engineDisplayName)")
                    .font(.headline)
                Spacer()

                Button("Save As…") {
                    FileExportService.saveFile(
                        suggestedName: URL(fileURLWithPath: screenshot.screenshotPath).lastPathComponent,
                        sourcePath: screenshot.screenshotPath
                    )
                }
            }
            .padding()

            Divider()

            GeometryReader { geometry in
                ScrollView(.vertical) {
                    if let nsImage = NSImage(contentsOfFile: screenshot.screenshotPath) {
                        // Scale down to fit the available width when the
                        // screenshot is wider than the window; never scale
                        // up past its actual size when it's narrower.
                        let displayWidth = min(nsImage.size.width, geometry.size.width)
                        Image(nsImage: nsImage)
                            .resizable()
                            .aspectRatio(contentMode: .fit)
                            .frame(width: displayWidth)
                            .frame(maxWidth: .infinity)
                    } else {
                        Text("Image not found")
                            .foregroundStyle(.secondary)
                            .padding()
                    }
                }
            }
        }
    }
}
