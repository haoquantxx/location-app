//
//  RemoteBridgeProtocol.swift
//  GeoTeleport (Shared — iOS & macOS)
//
//  Defines the local-network Bonjour companion protocol (`_geoteleport._tcp`) that allows
//  the GeoTeleport iOS app to discover a nearby Mac running GeoTeleport Mac and trigger
//  wireless GPS teleports or resets with a single tap from the iPhone screen.
//

import Foundation

public enum RemoteBridgeConstants {
    /// Bonjour service type advertised by the Mac companion host and browsed by the iOS app.
    public static let bonjourServiceType = "_geoteleport._tcp"
}

/// Command sent from the iOS companion app to the Mac companion bridge over local Wi-Fi.
public struct BridgeCommandRequest: Codable, Sendable {
    public enum Action: String, Codable, Sendable {
        case ping
        case teleport
        case resetGPS
    }

    public let action: Action
    public let coordinate: GeoCoordinate?
    public let placeTitle: String?

    public init(action: Action, coordinate: GeoCoordinate? = nil, placeTitle: String? = nil) {
        self.action = action
        self.coordinate = coordinate
        self.placeTitle = placeTitle
    }
}

/// Response returned from the Mac companion bridge back to the iOS app.
public struct BridgeCommandResponse: Codable, Sendable {
    public let success: Bool
    public let message: String
    public let hostName: String

    public init(success: Bool, message: String, hostName: String) {
        self.success = success
        self.message = message
        self.hostName = hostName
    }
}
