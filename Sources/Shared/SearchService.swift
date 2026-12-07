//
//  SearchService.swift
//  GeoTeleport (Shared — iOS & macOS)
//
//  Provides real-time Apple Maps place/address autocomplete (`MKLocalSearchCompleter`),
//  natural-language place resolution (`MKLocalSearch`), coordinate-string detection,
//  and reverse geocoding (`CLGeocoder`) without requiring third-party API keys.
//

import Foundation
import MapKit
import CoreLocation

/// Autocomplete dropdown item returned by `MKLocalSearchCompleter`.
public struct SearchSuggestion: Identifiable, Hashable {
    public let id = UUID()
    public let title: String
    public let subtitle: String
    fileprivate let completion: MKLocalSearchCompletion?

    public static func == (lhs: SearchSuggestion, rhs: SearchSuggestion) -> Bool {
        lhs.id == rhs.id
    }

    public func hash(into hasher: inout Hasher) {
        hasher.combine(id)
    }
}

/// Final resolved coordinate and formatted display labels for a searched location.
public struct ResolvedPlace: Sendable {
    public let title: String
    public let subtitle: String
    public let coordinate: GeoCoordinate

    public init(title: String, subtitle: String, coordinate: GeoCoordinate) {
        self.title = title
        self.subtitle = subtitle
        self.coordinate = coordinate
    }
}

@MainActor
public final class SearchService: NSObject, ObservableObject, MKLocalSearchCompleterDelegate {
    @Published public var suggestions: [SearchSuggestion] = []
    @Published public var isSearching: Bool = false

    private let completer = MKLocalSearchCompleter()
    private let geocoder = CLGeocoder()

    public override init() {
        super.init()
        completer.delegate = self
        completer.resultTypes = [.address, .pointOfInterest, .query]
    }

    /// Updates live autocomplete results as the user types in the search bar.
    public func updateQuery(_ query: String) {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            suggestions = []
            return
        }

        // If the user pasted raw coordinates, surface an immediate jump option
        if let parsed = GeoCoordinate.parse(trimmed) {
            suggestions = [
                SearchSuggestion(
                    title: "Jump to Coordinates: \(parsed.displayString)",
                    subtitle: "Latitude \(parsed.posixLatString), Longitude \(parsed.posixLonString)",
                    completion: nil
                )
            ]
            return
        }

        completer.queryFragment = trimmed
    }

    public func clearSuggestions() {
        suggestions = []
    }

    // MARK: - MKLocalSearchCompleterDelegate

    nonisolated public func completerDidUpdateResults(_ completer: MKLocalSearchCompleter) {
        let items = completer.results.prefix(7).map {
            SearchSuggestion(title: $0.title, subtitle: $0.subtitle, completion: $0)
        }
        Task { @MainActor in
            self.suggestions = Array(items)
        }
    }

    nonisolated public func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: Error) {
        Task { @MainActor in
            self.suggestions = []
        }
    }

    // MARK: - Place & Coordinate Resolution

    /// Resolves an autocomplete suggestion selected by the user into exact coordinates.
    public func resolve(suggestion: SearchSuggestion, fallbackQuery: String) async throws -> ResolvedPlace {
        isSearching = true
        defer { isSearching = false }

        if let completion = suggestion.completion {
            let request = MKLocalSearch.Request(completion: completion)
            let search = MKLocalSearch(request: request)
            let response = try await search.start()
            if let item = response.mapItems.first {
                return makeResolvedPlace(from: item, fallbackTitle: suggestion.title, fallbackSubtitle: suggestion.subtitle)
            }
        }

        return try await resolve(query: fallbackQuery)
    }

    /// Resolves a free-form search query or pasted coordinate pair into exact coordinates.
    public func resolve(query: String) async throws -> ResolvedPlace {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        isSearching = true
        defer { isSearching = false }

        if let coord = GeoCoordinate.parse(trimmed) {
            let info = await reverseGeocode(coordinate: coord)
            return ResolvedPlace(title: info.title, subtitle: info.subtitle, coordinate: coord)
        }

        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = trimmed
        let search = MKLocalSearch(request: request)
        let response = try await search.start()

        guard let item = response.mapItems.first else {
            throw NSError(
                domain: "GeoTeleport.Search",
                code: 404,
                userInfo: [NSLocalizedDescriptionKey: "No matching place found for \"\(trimmed)\"."]
            )
        }

        return makeResolvedPlace(from: item, fallbackTitle: trimmed, fallbackSubtitle: "")
    }

    /// Looks up the human-readable street/city/country label for a clicked map coordinate.
    public func reverseGeocode(coordinate: GeoCoordinate) async -> (title: String, subtitle: String) {
        if geocoder.isGeocoding {
            geocoder.cancelGeocode()
        }
        let loc = CLLocation(latitude: coordinate.latitude, longitude: coordinate.longitude)
        do {
            let placemarks = try await geocoder.reverseGeocodeLocation(loc)
            if let p = placemarks.first {
                let primaryParts = deduplicated([p.name, p.subLocality].compactMap { $0 })
                let secondaryParts = deduplicated([p.locality, p.administrativeArea, p.country].compactMap { $0 })

                let title = primaryParts.first ?? secondaryParts.first ?? "Pinned Location"
                let subtitleCandidates = (Array(primaryParts.dropFirst()) + secondaryParts).filter { $0 != title }
                let subtitle = deduplicated(subtitleCandidates).joined(separator: ", ")
                return (title, subtitle.isEmpty ? coordinate.displayString : subtitle)
            }
        } catch {
            // Gracefully fall back to coordinate text when offline or throttled
        }
        return ("Pinned Location", coordinate.displayString)
    }

    private func makeResolvedPlace(from item: MKMapItem, fallbackTitle: String, fallbackSubtitle: String) -> ResolvedPlace {
        let p = item.placemark
        let coord = GeoCoordinate(latitude: p.coordinate.latitude, longitude: p.coordinate.longitude)
        let title = item.name ?? p.name ?? fallbackTitle
        let addressParts = deduplicated([p.subLocality, p.locality, p.administrativeArea, p.country].compactMap { $0 })
            .filter { $0 != title }
        let subtitle = addressParts.isEmpty
            ? (fallbackSubtitle.isEmpty ? coord.displayString : fallbackSubtitle)
            : addressParts.joined(separator: ", ")
        return ResolvedPlace(title: title, subtitle: subtitle, coordinate: coord)
    }

    private func deduplicated(_ items: [String]) -> [String] {
        var seen = Set<String>()
        var out: [String] = []
        for item in items where !item.isEmpty {
            if seen.insert(item).inserted {
                out.append(item)
            }
        }
        return out
    }
}
