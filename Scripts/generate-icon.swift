#!/usr/bin/env swift
// Generates Icon/AppIcon.icns from the Bellow badge mark.
//
// Renders the white badge SVG centered on a dark square at every size
// macOS wants in an .iconset, then shells out to `iconutil` to pack them
// into a single .icns. Uses AppKit's native SVG rendering (NSImage loads
// SVG directly since macOS 12), so there's no external rasterizer
// dependency (no rsvg-convert / ImageMagick / Node needed).
//
// Usage: swift Scripts/generate-icon.swift

import AppKit
import Foundation

let repoRoot = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent() // Scripts
    .deletingLastPathComponent() // repo root

let svgPath = repoRoot.appendingPathComponent("Branding/badge-dark.svg") // white mark
let iconDir = repoRoot.appendingPathComponent("Icon")
let iconsetDir = iconDir.appendingPathComponent("AppIcon.iconset")
let icnsPath = iconDir.appendingPathComponent("AppIcon.icns")

guard let badge = NSImage(contentsOfFile: svgPath.path) else {
    FileHandle.standardError.write("Could not load \(svgPath.path)\n".data(using: .utf8)!)
    exit(1)
}

// Soft near-black, not pure black — macOS applies the rounded-square mask
// and shadow automatically to a full-bleed square image.
let backgroundColor = NSColor(calibratedRed: 0.078, green: 0.078, blue: 0.086, alpha: 1.0)
let markScale: CGFloat = 0.6 // fraction of canvas the badge's longest side occupies

func renderPNG(size: Int) -> Data {
    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: size,
        pixelsHigh: size,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ) else {
        fatalError("Could not create bitmap rep at size \(size)")
    }
    rep.size = NSSize(width: size, height: size)

    NSGraphicsContext.saveGraphicsState()
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.current = ctx

    backgroundColor.setFill()
    NSRect(x: 0, y: 0, width: size, height: size).fill()

    let svgSize = badge.size
    let maxDim = CGFloat(size) * markScale
    let scale = min(maxDim / svgSize.width, maxDim / svgSize.height)
    let drawSize = NSSize(width: svgSize.width * scale, height: svgSize.height * scale)
    let origin = NSPoint(x: (CGFloat(size) - drawSize.width) / 2, y: (CGFloat(size) - drawSize.height) / 2)
    badge.draw(
        in: NSRect(origin: origin, size: drawSize),
        from: NSRect(origin: .zero, size: svgSize),
        operation: .sourceOver,
        fraction: 1.0
    )

    ctx.flushGraphics()
    NSGraphicsContext.restoreGraphicsState()

    guard let png = rep.representation(using: .png, properties: [:]) else {
        fatalError("Could not encode PNG at size \(size)")
    }
    return png
}

let sizes: [(name: String, pixels: Int)] = [
    ("icon_16x16", 16),
    ("icon_16x16@2x", 32),
    ("icon_32x32", 32),
    ("icon_32x32@2x", 64),
    ("icon_128x128", 128),
    ("icon_128x128@2x", 256),
    ("icon_256x256", 256),
    ("icon_256x256@2x", 512),
    ("icon_512x512", 512),
    ("icon_512x512@2x", 1024),
]

try? FileManager.default.removeItem(at: iconsetDir)
try! FileManager.default.createDirectory(at: iconsetDir, withIntermediateDirectories: true)

for entry in sizes {
    let data = renderPNG(size: entry.pixels)
    let fileURL = iconsetDir.appendingPathComponent("\(entry.name).png")
    try! data.write(to: fileURL)
    print("Wrote \(fileURL.lastPathComponent) (\(entry.pixels)x\(entry.pixels))")
}

let process = Process()
process.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
process.arguments = ["-c", "icns", iconsetDir.path, "-o", icnsPath.path]
try! process.run()
process.waitUntilExit()

if process.terminationStatus == 0 {
    print("Wrote \(icnsPath.path)")
} else {
    FileHandle.standardError.write("iconutil failed with status \(process.terminationStatus)\n".data(using: .utf8)!)
    exit(1)
}
