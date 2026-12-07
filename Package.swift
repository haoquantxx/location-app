// swift-tools-version: 5.10
// Package.swift
// Swift Package Manager manifest for building the macOS GeoTeleport app from source.

import PackageDescription

let package = Package(
    name: "GeoTeleport",
    platforms: [
        .macOS(.v14),
        .iOS(.v17)
    ],
    products: [
        .library(name: "GeoTeleportShared", targets: ["GeoTeleportShared"]),
        .executable(name: "GeoTeleport", targets: ["GeoTeleport"])
    ],
    targets: [
        .target(
            name: "GeoTeleportShared",
            path: "Sources/Shared"
        ),
        .executableTarget(
            name: "GeoTeleport",
            dependencies: ["GeoTeleportShared"],
            path: "Sources/GeoTeleportMac"
        )
    ]
)
