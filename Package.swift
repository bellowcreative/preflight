// swift-tools-version:5.10
import PackageDescription

let package = Package(
    name: "Preflight",
    platforms: [
        .macOS(.v14)
    ],
    targets: [
        .executableTarget(
            name: "Preflight",
            path: "Sources/Preflight"
        )
    ]
)
