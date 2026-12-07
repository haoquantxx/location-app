//
//  Models.swift
//  GeoTeleport (Shared — iOS & macOS)
//
//  Core domain models shared between the macOS desktop controller and the iOS companion app,
//  including GPS coordinate parsing, great-circle (Haversine) distance & cooldown math,
//  GPX XML export, curated world presets, and persistent user state.
//

import Foundation
import CoreLocation
import MapKit

// MARK: - GPS Coordinate Model

/// Represents a validated WGS-84 latitude/longitude coordinate pair.
public struct GeoCoordinate: Codable, Equatable, Hashable, Sendable {
    public var latitude: Double
    public var longitude: Double

    public init(latitude: Double, longitude: Double) {
        self.latitude = latitude
        self.longitude = longitude
    }

    /// Converts to Apple CoreLocation's `CLLocationCoordinate2D`.
    public var clCoordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }

    /// Ensures latitude is within [-90, 90] and longitude is within [-180, 180].
    public var isValid: Bool {
        latitude.isFinite && longitude.isFinite &&
        (-90.0...90.0).contains(latitude) &&
        (-180.0...180.0).contains(longitude)
    }

    /// Always formats using `.` as the decimal separator regardless of system locale,
    /// which is required by `xcrun devicectl`, `simctl`, and GPX XML files.
    public var posixLatString: String {
        String(format: "%.6f", locale: Locale(identifier: "en_US_POSIX"), latitude)
    }

    public var posixLonString: String {
        String(format: "%.6f", locale: Locale(identifier: "en_US_POSIX"), longitude)
    }

    /// Human-readable `"lat, lon"` string for UI display and clipboard copy.
    public var displayString: String {
        "\(posixLatString), \(posixLonString)"
    }

    /// Computes the great-circle (Haversine) distance in meters to another coordinate.
    public func distanceMeters(to other: GeoCoordinate) -> Double {
        let loc1 = CLLocation(latitude: latitude, longitude: longitude)
        let loc2 = CLLocation(latitude: other.latitude, longitude: other.longitude)
        return loc1.distance(from: loc2)
    }

    /// Generates a standard GPX 1.1 XML document for this coordinate, compatible with Xcode
    /// location simulation and third-party navigation apps.
    public func toGPXDocument(name: String) -> String {
        let escapedName = name
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
        let isoNow = ISO8601DateFormatter().string(from: Date())
        return """
        <?xml version="1.0" encoding="UTF-8"?>
        <gpx version="1.1" creator="GeoTeleport" xmlns="http://www.topografix.com/GPX/1/1">
            <wpt lat="\(posixLatString)" lon="\(posixLonString)">
                <name>\(escapedName)</name>
                <time>\(isoNow)</time>
            </wpt>
        </gpx>
        """
    }

    /// Estimates a realistic travel cooldown window based on jump distance (similar to AnyCoord / AnyGo).
    public static func suggestedCooldownDescription(distanceMeters: Double) -> String {
        let km = distanceMeters / 1000.0
        switch km {
        case ..<1.0: return "< 1 min"
        case 1.0..<5.0: return "2 min"
        case 5.0..<10.0: return "6 min"
        case 10.0..<25.0: return "12 min"
        case 25.0..<50.0: return "20 min"
        case 50.0..<100.0: return "30 min"
        case 100.0..<250.0: return "45 min"
        case 250.0..<500.0: return "60 min"
        case 500.0..<1000.0: return "90 min"
        default: return "120 min (2h max)"
        }
    }

    /// Formats a distance in meters into `"450 m"`, `"12.34 km"`, or `"1,250 km"`.
    public static func formatDistance(_ meters: Double) -> String {
        if meters < 1000 {
            return String(format: "%.0f m", meters)
        } else if meters < 100_000 {
            return String(format: "%.2f km", meters / 1000.0)
        } else {
            return String(format: "%.0f km", meters / 1000.0)
        }
    }

    /// Flexibly parses coordinate strings such as:
    /// - `"35.6762, 139.6503"`
    /// - `"(40.773841 -73.970846)"`
    /// - `"33.856784° S, 151.215297° E"`
    public static func parse(_ raw: String) -> GeoCoordinate? {
        let cleaned = raw
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "(", with: "")
            .replacingOccurrences(of: ")", with: "")
            .replacingOccurrences(of: "°", with: "")

        let parts: [String]
        if cleaned.contains(",") {
            parts = cleaned.split(separator: ",").map { String($0).trimmingCharacters(in: .whitespaces) }
        } else {
            parts = cleaned.split(whereSeparator: { $0.isWhitespace }).map(String.init)
        }

        guard parts.count == 2,
              let lat = parseComponent(parts[0], negativeHemispheres: ["S", "s"]),
              let lon = parseComponent(parts[1], negativeHemispheres: ["W", "w"])
        else {
            return nil
        }

        let candidate = GeoCoordinate(latitude: lat, longitude: lon)
        return candidate.isValid ? candidate : nil
    }

    private static func parseComponent(_ token: String, negativeHemispheres: Set<Character>) -> Double? {
        var working = token.trimmingCharacters(in: .whitespaces)
        var sign = 1.0
        if let suffix = working.last, suffix.isLetter {
            if negativeHemispheres.contains(suffix) {
                sign = -1.0
            } else if !["N", "n", "E", "e"].contains(suffix) {
                return nil
            }
            working.removeLast()
            working = working.trimmingCharacters(in: .whitespaces)
        }
        guard let numeric = Double(working) else { return nil }
        return numeric * sign
    }
}

// MARK: - Saved Locations & Curated World Presets

/// A named location entry used in World Presets, Favorites, and Recent Teleport History.
public struct SavedSpot: Identifiable, Codable, Equatable, Hashable, Sendable {
    public var id: UUID
    public var title: String
    public var subtitle: String
    public var coordinate: GeoCoordinate
    public var timestamp: Date

    public init(
        id: UUID = UUID(),
        title: String,
        subtitle: String,
        coordinate: GeoCoordinate,
        timestamp: Date = Date()
    ) {
        self.id = id
        self.title = title
        self.subtitle = subtitle
        self.coordinate = coordinate
        self.timestamp = timestamp
    }

    /// Built-in world landmarks for instant one-tap testing.
    public static let presets: [SavedSpot] = [
        SavedSpot(
            title: "Shibuya Crossing",
            subtitle: "Tokyo, Japan",
            coordinate: GeoCoordinate(latitude: 35.659494, longitude: 139.700556)
        ),
        SavedSpot(
            title: "Central Park (Bethesda Terrace)",
            subtitle: "New York, USA",
            coordinate: GeoCoordinate(latitude: 40.773841, longitude: -73.970846)
        ),
        SavedSpot(
            title: "Pier 39",
            subtitle: "San Francisco, USA",
            coordinate: GeoCoordinate(latitude: 37.808673, longitude: -122.409821)
        ),
        SavedSpot(
            title: "Myeongdong",
            subtitle: "Seoul, South Korea",
            coordinate: GeoCoordinate(latitude: 37.563656, longitude: 126.982969)
        ),
        SavedSpot(
            title: "Big Ben & Westminster",
            subtitle: "London, UK",
            coordinate: GeoCoordinate(latitude: 51.500729, longitude: -0.124625)
        ),
        SavedSpot(
            title: "Eiffel Tower",
            subtitle: "Paris, France",
            coordinate: GeoCoordinate(latitude: 48.858370, longitude: 2.294481)
        ),
        SavedSpot(
            title: "Taipei 101",
            subtitle: "Taipei, Taiwan",
            coordinate: GeoCoordinate(latitude: 25.033964, longitude: 121.564468)
        ),
        SavedSpot(
            title: "Marina Bay Sands",
            subtitle: "Singapore",
            coordinate: GeoCoordinate(latitude: 1.283400, longitude: 103.860700)
        ),
        SavedSpot(
            title: "Sydney Opera House",
            subtitle: "Sydney, Australia",
            coordinate: GeoCoordinate(latitude: -33.856784, longitude: 151.215297)
        )
    ]
}

// MARK: - Map Style & Status Banner Models

/// Visual map rendering mode shared across iOS and macOS.
public enum MapDisplayStyle: String, CaseIterable, Identifiable, Sendable {
    case standard = "Standard"
    case hybrid = "Hybrid"
    case satellite = "Satellite"

    public var id: String { rawValue }

    #if os(macOS)
    public var mkMapType: MKMapType {
        switch self {
        case .standard: return .standard
        case .hybrid: return .hybrid
        case .satellite: return .satellite
        }
    }
    #endif
}

/// Toast / banner feedback message displayed after user actions.
public struct StatusMessage: Equatable, Sendable {
    public enum Level: Equatable, Sendable {
        case info
        case success
        case warning
        case error
    }

    public let level: Level
    public let title: String
    public let detail: String?
    public let timestamp: Date

    public init(level: Level, title: String, detail: String? = nil, timestamp: Date = Date()) {
        self.level = level
        self.title = title
        self.detail = detail
        self.timestamp = timestamp
    }
}

/// JSON structure saved to Application Support / Documents for Favorites & History persistence.
public struct PersistedState: Codable, Sendable {
    public var favorites: [SavedSpot]
    public var history: [SavedSpot]
    public var lastTarget: GeoCoordinate?
    public var lastTargetTitle: String?
    public var lastTargetSubtitle: String?

    public init(
        favorites: [SavedSpot] = [],
        history: [SavedSpot] = [],
        lastTarget: GeoCoordinate? = nil,
        lastTargetTitle: String? = nil,
        lastTargetSubtitle: String? = nil
    ) {
        self.favorites = favorites
        self.history = history
        self.lastTarget = lastTarget
        self.lastTargetTitle = lastTargetTitle
        self.lastTargetSubtitle = lastTargetSubtitle
    }
}
