import SwiftUI

struct ScreenshotGridView: View {
    let results: CrossBrowserResults
    let onOpenFullSize: (ScreenshotResult) -> Void

    private let columns = [
        GridItem(.flexible(), spacing: 16),
        GridItem(.flexible(), spacing: 16),
        GridItem(.flexible(), spacing: 16),
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            HStack {
                Text("Screenshots")
                    .font(.title3.bold())
                Spacer()
                if !results.screenshots.isEmpty {
                    Button("Download All…") {
                        if let destination = FileExportService.chooseDestinationFolder(prompt: "Choose") {
                            FileExportService.downloadAll(results.screenshots, to: destination)
                        }
                    }
                }
            }

            if results.screenshots.isEmpty {
                Text("No screenshots captured.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(results.screenshotsByViewport, id: \.viewport) { group in
                    VStack(alignment: .leading, spacing: 10) {
                        Text(group.viewport.capitalized)
                            .font(.headline)
                        LazyVGrid(columns: columns, spacing: 16) {
                            ForEach(group.results) { screenshot in
                                ScreenshotThumbnail(screenshot: screenshot) {
                                    onOpenFullSize(screenshot)
                                }
                            }
                        }
                    }
                }

                advisoryNote
            }
        }
    }

    private var advisoryNote: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "info.circle")
                .foregroundStyle(.secondary)
            Text("Screenshots are a point-in-time capture. Lazy-loaded or animated content may not be fully represented here — this is a general limitation of screenshot-based checks, not a detected fault.")
                .foregroundStyle(.secondary)
        }
        .font(.caption)
        .padding(.top, 4)
    }
}

private struct ScreenshotThumbnail: View {
    let screenshot: ScreenshotResult
    let onTap: () -> Void
    @State private var isHovering = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ZStack(alignment: .topTrailing) {
                thumbnailImage
                    .frame(height: 150)
                    .frame(maxWidth: .infinity)
                    .background(Color(nsColor: .textBackgroundColor))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .strokeBorder(Color.primary.opacity(0.08))
                    )
                    // Tight to exactly this rectangle — nothing outside the
                    // card's own bounds is tappable, fixing the bug where
                    // clicking near (but not on) a thumbnail opened it.
                    .contentShape(RoundedRectangle(cornerRadius: 8))
                    .onTapGesture(perform: onTap)

                if screenshot.hasWarnings || screenshot.loadFailed {
                    HStack(spacing: 4) {
                        if screenshot.loadFailed {
                            badge(systemImage: "exclamationmark.triangle.fill", tint: .orange, tooltip: screenshot.status)
                        }
                        if !screenshot.brokenImages.isEmpty {
                            badge(systemImage: "photo.badge.exclamationmark", tint: .red, tooltip: "\(screenshot.brokenImages.count) broken image(s)")
                        }
                    }
                    .padding(6)
                    .allowsHitTesting(false)
                }
            }

            HStack {
                Text(screenshot.engineDisplayName)
                    .font(.subheadline.weight(.medium))
                Spacer()
                if isHovering {
                    Menu {
                        Button("Save As…") {
                            FileExportService.saveFile(
                                suggestedName: URL(fileURLWithPath: screenshot.screenshotPath).lastPathComponent,
                                sourcePath: screenshot.screenshotPath
                            )
                        }
                        Button("Show in Finder") {
                            FileExportService.revealInFinder(screenshot.screenshotPath)
                        }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                    }
                    .menuStyle(.borderlessButton)
                    .frame(width: 20)
                }
            }
        }
        .onHover { isHovering = $0 }
    }

    @ViewBuilder
    private var thumbnailImage: some View {
        if let nsImage = NSImage(contentsOfFile: screenshot.screenshotPath) {
            Image(nsImage: nsImage)
                .resizable()
                .aspectRatio(contentMode: .fill)
                .frame(maxWidth: .infinity, maxHeight: 150, alignment: .top)
                .clipped()
        } else {
            VStack(spacing: 6) {
                Image(systemName: "photo")
                    .foregroundStyle(.secondary)
                Text("No image")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private func badge(systemImage: String, tint: Color, tooltip: String) -> some View {
        Image(systemName: systemImage)
            .font(.caption)
            .foregroundStyle(.white)
            .padding(5)
            .background(tint, in: Circle())
            .help(tooltip)
    }
}
