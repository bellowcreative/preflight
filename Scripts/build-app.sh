#!/bin/bash
# Builds Preflight.app: compiles the SwiftUI executable via SPM (no Xcode
# needed), then hand-assembles a proper .app bundle around it — Info.plist,
# app icon, and the Node/Playwright sidecar copied into Resources.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG="${1:-debug}" # debug (fast, for iterating) or release

cd "$ROOT"

echo "==> swift build -c $CONFIG"
swift build -c "$CONFIG"

BIN_PATH="$ROOT/.build/arm64-apple-macosx/$CONFIG/Preflight"
if [ ! -f "$BIN_PATH" ]; then
  # Fall back to whatever arch swift build actually produced.
  BIN_PATH="$(swift build -c "$CONFIG" --show-bin-path)/Preflight"
fi

APP="$ROOT/dist/Preflight.app"
CONTENTS="$APP/Contents"
MACOS="$CONTENTS/MacOS"
RESOURCES="$CONTENTS/Resources"

echo "==> Assembling $APP"
rm -rf "$APP"
mkdir -p "$MACOS" "$RESOURCES"

cp "$BIN_PATH" "$MACOS/Preflight"

cat > "$CONTENTS/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleName</key>
	<string>PreFlight</string>
	<key>CFBundleDisplayName</key>
	<string>PreFlight</string>
	<key>CFBundleIdentifier</key>
	<string>com.bellowcreative.preflight</string>
	<key>CFBundleExecutable</key>
	<string>Preflight</string>
	<key>CFBundleIconFile</key>
	<string>AppIcon</string>
	<key>CFBundlePackageType</key>
	<string>APPL</string>
	<key>CFBundleShortVersionString</key>
	<string>1.0</string>
	<key>CFBundleVersion</key>
	<string>1</string>
	<key>LSMinimumSystemVersion</key>
	<string>14.0</string>
	<key>LSApplicationCategoryType</key>
	<string>public.app-category.developer-tools</string>
	<key>NSHighResolutionCapable</key>
	<true/>
	<key>NSHumanReadableCopyright</key>
	<string>Bellow Creative — internal tool</string>
</dict>
</plist>
PLIST

if [ -f "$ROOT/Icon/AppIcon.icns" ]; then
  cp "$ROOT/Icon/AppIcon.icns" "$RESOURCES/AppIcon.icns"
else
  echo "warning: Icon/AppIcon.icns not found — run Scripts/generate-icon.swift first" >&2
fi

echo "==> Copying sidecar (Node/Playwright)"
mkdir -p "$RESOURCES/sidecar"
rsync -a --exclude '.git' "$ROOT/Sidecar/" "$RESOURCES/sidecar/"

echo "==> Copying branding assets"
mkdir -p "$RESOURCES/branding"
cp "$ROOT/Branding/"*.svg "$RESOURCES/branding/"

echo "==> Ad-hoc signing"
codesign --force --deep --sign - "$APP"

echo "==> Done: $APP"
