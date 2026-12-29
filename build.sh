#!/bin/zsh
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

APP_NAME="GeoTeleport"
APP_BUNDLE="$PROJECT_DIR/${APP_NAME}.app"
CONTENTS_DIR="$APP_BUNDLE/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

echo "==> Building $APP_NAME (Release)..."
swift build -c release

BIN_PATH="$(swift build -c release --show-bin-path)/$APP_NAME"

echo "==> Assembling ${APP_NAME}.app bundle..."
rm -rf "$APP_BUNDLE"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"
cp "$BIN_PATH" "$MACOS_DIR/$APP_NAME"
chmod +x "$MACOS_DIR/$APP_NAME"

# Generate custom AppIcon.icns using CoreGraphics + iconutil
ICON_WORK="$(mktemp -d)"
ICONSET_DIR="$ICON_WORK/AppIcon.iconset"
mkdir -p "$ICONSET_DIR"

swift - "$ICONSET_DIR" <<'SWIFT_ICON'
import AppKit
import CoreGraphics

let outDir = CommandLine.arguments[1]

func renderIcon(pixelSize: Int) -> Data? {
    let s = CGFloat(pixelSize)
    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: pixelSize,
        pixelsHigh: pixelSize,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ) else { return nil }

    NSGraphicsContext.saveGraphicsState()
    guard let nsCtx = NSGraphicsContext(bitmapImageRep: rep) else { return nil }
    NSGraphicsContext.current = nsCtx
    let ctx = nsCtx.cgContext

    // Transparent canvas with macOS rounded squircle inset
    let inset = s * 0.08
    let rect = CGRect(x: inset, y: inset, width: s - inset * 2, height: s - inset * 2)
    let radius = rect.width * 0.225
    let bgPath = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)

    ctx.saveGState()
    ctx.addPath(bgPath)
    ctx.clip()

    let colors = [
        CGColor(red: 0.05, green: 0.22, blue: 0.68, alpha: 1.0),
        CGColor(red: 0.04, green: 0.56, blue: 0.96, alpha: 1.0),
        CGColor(red: 0.12, green: 0.82, blue: 0.92, alpha: 1.0)
    ] as CFArray
    let space = CGColorSpaceCreateDeviceRGB()
    if let grad = CGGradient(colorsSpace: space, colors: colors, locations: [0.0, 0.55, 1.0]) {
        ctx.drawLinearGradient(
            grad,
            start: CGPoint(x: rect.minX, y: rect.minY),
            end: CGPoint(x: rect.maxX, y: rect.maxY),
            options: []
        )
    }

    // Concentric radar rings
    let center = CGPoint(x: s * 0.5, y: s * 0.46)
    ctx.setStrokeColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.20))
    ctx.setLineWidth(max(1.5, s * 0.015))
    for factor in [0.18, 0.30, 0.42] as [CGFloat] {
        let r = s * factor
        ctx.strokeEllipse(in: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2))
    }

    // Drop pin silhouette
    let pinTopY = s * 0.74
    let pinBottomY = s * 0.25
    let bulbRadius = s * 0.165
    let bulbCenter = CGPoint(x: s * 0.5, y: pinTopY - bulbRadius)

    let pinPath = CGMutablePath()
    pinPath.move(to: CGPoint(x: s * 0.5, y: pinBottomY))
    pinPath.addCurve(
        to: CGPoint(x: bulbCenter.x - bulbRadius, y: bulbCenter.y),
        control1: CGPoint(x: s * 0.5 - bulbRadius * 0.45, y: pinBottomY + bulbRadius * 0.7),
        control2: CGPoint(x: bulbCenter.x - bulbRadius, y: bulbCenter.y - bulbRadius * 0.55)
    )
    pinPath.addArc(
        center: bulbCenter,
        radius: bulbRadius,
        startAngle: .pi,
        endAngle: 0,
        clockwise: true
    )
    pinPath.addCurve(
        to: CGPoint(x: s * 0.5, y: pinBottomY),
        control1: CGPoint(x: bulbCenter.x + bulbRadius, y: bulbCenter.y - bulbRadius * 0.55),
        control2: CGPoint(x: s * 0.5 + bulbRadius * 0.45, y: pinBottomY + bulbRadius * 0.7)
    )
    pinPath.closeSubpath()

    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.02), blur: s * 0.05, color: CGColor(red: 0, green: 0, blue: 0, alpha: 0.35))
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.98))
    ctx.addPath(pinPath)
    ctx.fillPath()
    ctx.restoreGState()

    // Inner cyan/blue dot inside pin
    let innerR = bulbRadius * 0.44
    ctx.setFillColor(CGColor(red: 0.06, green: 0.42, blue: 0.90, alpha: 1.0))
    ctx.fillEllipse(in: CGRect(x: bulbCenter.x - innerR, y: bulbCenter.y - innerR, width: innerR * 2, height: innerR * 2))

    ctx.restoreGState()
    NSGraphicsContext.restoreGraphicsState()

    return rep.representation(using: .png, properties: [:])
}

let specs: [(String, Int)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024)
]

for (name, px) in specs {
    if let data = renderIcon(pixelSize: px) {
        try data.write(to: URL(fileURLWithPath: "\(outDir)/\(name)"))
    }
}
SWIFT_ICON

iconutil -c icns "$ICONSET_DIR" -o "$RESOURCES_DIR/AppIcon.icns"
rm -rf "$ICON_WORK"

cat > "$CONTENTS_DIR/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>en</string>
    <key>CFBundleDisplayName</key>
    <string>GeoTeleport</string>
    <key>CFBundleExecutable</key>
    <string>GeoTeleport</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundleIdentifier</key>
    <string>com.local.geoteleport.mac</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>GeoTeleport</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>1.0.0</string>
    <key>CFBundleVersion</key>
    <string>1</string>
    <key>LSMinimumSystemVersion</key>
    <string>14.0</string>
    <key>NSHighResolutionCapable</key>
    <true/>
</dict>
</plist>
PLIST

codesign --force --deep --sign - "$APP_BUNDLE"

echo "==> Successfully built: $APP_BUNDLE"
