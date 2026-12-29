//
//  MacViewModel.swift
//  GeoTeleportMac
//
//  Main @MainActor state coordinator for the macOS app. Orchestrates:
//  - Physical iOS & Simulator discovery (`DeviceService`)
//  - Map coordinate selection, search autocomplete, & reverse geocoding (`SearchService`)
//  - StoreKit 2 Free-Trial ("Free Taste") & Paywall gating (`StoreManager`)
//  - Automatic & manual iPhone Developer Mode popup wizard (`DeveloperModeSheetView`)
//  - Local-network Bonjour companion server (`MacBonjourServer`) for the iOS app
//

import Foundation
import SwiftUI
import AppKit
#if canImport(GeoTeleportShared)
import GeoTeleportShared
#endif

@MainActor
final class MacViewModel: ObservableObject {
    // MARK: - Discovered Devices State
    @Published var devices: [IOSDevice] = []
    @Published var selectedDeviceID: String?
    @Published var applyToAllConnected: Bool = false
    @Published var isRefreshingDevices: Bool = false
    @Published var isPerformingAction: Bool = false

    /// Active simulated coordinates per device UDID.
    @Published var activeSimulations: [String: GeoCoordinate] = [:]

    // MARK: - Map & Target Pin State
    @Published var targetCoordinate: GeoCoordinate = GeoCoordinate(latitude: 35.659494, longitude: 139.700556)
    @Published var targetTitle: String = "Shibuya Crossing"
    @Published var targetSubtitle: String = "Tokyo, Japan"
    @Published var latitudeInput: String = "35.659494"
    @Published var longitudeInput: String = "139.700556"

    @Published var mapStyle: MapDisplayStyle = .standard
    @Published var cameraRequestID: UUID = UUID()
    @Published var cameraSpanDelta: Double = 0.025

    // MARK: - Search & Persistence State
    @Published var searchQuery: String = ""
    @Published var showSuggestions: Bool = false
    let searchService = SearchService()

    @Published var favorites: [SavedSpot] = []
    @Published var history: [SavedSpot] = []
    @Published var status: StatusMessage?

    // MARK: - Modal Sheets (Paywall & Developer Mode Wizard)
    @Published var showPaywallSheet: Bool = false
    @Published var showDeveloperModeSheet: Bool = false
    @Published var isRunningDevModeAction: Bool = false
    @Published var devModeActionMessage: (text: String, isError: Bool)?

    let store = StoreManager.shared

    private let bonjourServer = MacBonjourServer()
    private var promptedDevModeDeviceIDs: Set<String> = []
    private var refreshTimerTask: Task<Void, Never>?
    private var reverseGeocodeTask: Task<Void, Never>?

    // MARK: - Computed Helpers

    var selectedDevice: IOSDevice? {
        guard let id = selectedDeviceID else { return nil }
        return devices.first { $0.id == id }
    }

    var activeDevicesList: [IOSDevice] {
        devices.filter { $0.connectionType != .simulatorShutdown }
    }

    var shutdownSimulatorsList: [IOSDevice] {
        devices.filter { $0.connectionType == .simulatorShutdown }
    }

    var activeCoordinateForSelectedDevice: GeoCoordinate? {
        guard let id = selectedDeviceID else { return nil }
        return activeSimulations[id]
    }

    var isCurrentTargetFavorited: Bool {
        favorites.contains { $0.coordinate.distanceMeters(to: targetCoordinate) < 8.0 }
    }

    var jumpDistanceInfo: (distanceText: String, cooldownText: String)? {
        guard let currentSim = activeCoordinateForSelectedDevice else { return nil }
        let dist = currentSim.distanceMeters(to: targetCoordinate)
        guard dist > 5.0 else { return nil }
        return (
            GeoCoordinate.formatDistance(dist),
            GeoCoordinate.suggestedCooldownDescription(distanceMeters: dist)
        )
    }

    // MARK: - Lifecycle

    init() {
        loadPersistedState()
        setupBonjourCompanionBridge()
        startAutoRefresh()
    }

    deinit {
        refreshTimerTask?.cancel()
    }

    // MARK: - Device Discovery Polling

    func startAutoRefresh() {
        refreshTimerTask?.cancel()
        refreshTimerTask = Task { [weak self] in
            await self?.refreshDevices(showIndicator: true)
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 7_000_000_000)
                if Task.isCancelled { break }
                await self?.refreshDevices(showIndicator: false)
            }
        }
    }

    func refreshDevices(showIndicator: Bool = true) async {
        if showIndicator {
            isRefreshingDevices = true
        }

        let discovered = await DeviceService.shared.discoverDevices()
        self.devices = discovered

        if let current = selectedDeviceID, discovered.contains(where: { $0.id == current }) {
            if let curDev = discovered.first(where: { $0.id == current }),
               curDev.connectionType == .simulatorShutdown,
               let better = discovered.first(where: { $0.isActivelyConnected || $0.connectionType == .unpaired }) {
                selectedDeviceID = better.id
            }
        } else {
            selectedDeviceID = discovered.first?.id
        }

        // Automatically open the Developer Mode Setup popup the first time an iPhone needs setup
        if let needsSetup = discovered.first(where: {
            $0.kind == .physical && (!$0.developerModeEnabled || $0.connectionType == .unpaired)
        }), !promptedDevModeDeviceIDs.contains(needsSetup.id) {
            promptedDevModeDeviceIDs.insert(needsSetup.id)
            selectedDeviceID = needsSetup.id
            devModeActionMessage = nil
            showDeveloperModeSheet = true
        }

        if showIndicator {
            isRefreshingDevices = false
        }
    }

    // MARK: - Map Selection & Search

    func selectCoordinateOnMap(_ coord: GeoCoordinate, recenter: Bool = false, spanDelta: Double? = nil) {
        guard coord.isValid else { return }
        targetCoordinate = coord
        latitudeInput = coord.posixLatString
        longitudeInput = coord.posixLonString
        showSuggestions = false

        if let span = spanDelta {
            cameraSpanDelta = span
        }
        if recenter {
            cameraRequestID = UUID()
        }

        targetTitle = "Locating address…"
        targetSubtitle = coord.displayString

        reverseGeocodeTask?.cancel()
        reverseGeocodeTask = Task { [weak self] in
            guard let self else { return }
            let info = await self.searchService.reverseGeocode(coordinate: coord)
            if !Task.isCancelled {
                self.targetTitle = info.title
                self.targetSubtitle = info.subtitle
                self.savePersistedState()
            }
        }
    }

    func selectSavedSpot(_ spot: SavedSpot) {
        reverseGeocodeTask?.cancel()
        targetCoordinate = spot.coordinate
        targetTitle = spot.title
        targetSubtitle = spot.subtitle
        latitudeInput = spot.coordinate.posixLatString
        longitudeInput = spot.coordinate.posixLonString
        showSuggestions = false
        cameraSpanDelta = 0.018
        cameraRequestID = UUID()
        savePersistedState()
    }

    func applyManualCoordinateFields() -> Bool {
        guard let parsed = GeoCoordinate.parse("\(latitudeInput), \(longitudeInput)") else {
            status = StatusMessage(
                level: .error,
                title: "Invalid Coordinates",
                detail: "Enter decimal Latitude (-90 to 90) and Longitude (-180 to 180)."
            )
            return false
        }
        selectCoordinateOnMap(parsed, recenter: true, spanDelta: 0.018)
        return true
    }

    func nudgeTarget(dLat: Double, dLon: Double) {
        let newLat = min(90.0, max(-90.0, targetCoordinate.latitude + dLat))
        var newLon = targetCoordinate.longitude + dLon
        if newLon > 180.0 { newLon -= 360.0 }
        if newLon < -180.0 { newLon += 360.0 }
        selectCoordinateOnMap(GeoCoordinate(latitude: newLat, longitude: newLon), recenter: true)
    }

    func centerMapOnTarget() {
        cameraRequestID = UUID()
    }

    func onSearchQueryChanged(_ newValue: String) {
        if newValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            searchService.clearSuggestions()
            showSuggestions = false
        } else {
            searchService.updateQuery(newValue)
            showSuggestions = true
        }
    }

    func submitSearchQuery() {
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return }
        showSuggestions = false

        Task {
            do {
                let resolved = try await searchService.resolve(query: q)
                applyResolvedPlace(resolved)
            } catch {
                status = StatusMessage(level: .warning, title: "Location Not Found", detail: error.localizedDescription)
            }
        }
    }

    func chooseSuggestion(_ suggestion: SearchSuggestion) {
        let fallback = searchQuery
        searchQuery = suggestion.title
        showSuggestions = false

        Task {
            do {
                let resolved = try await searchService.resolve(suggestion: suggestion, fallbackQuery: fallback)
                applyResolvedPlace(resolved)
            } catch {
                status = StatusMessage(level: .warning, title: "Could Not Resolve Place", detail: error.localizedDescription)
            }
        }
    }

    private func applyResolvedPlace(_ place: ResolvedPlace) {
        reverseGeocodeTask?.cancel()
        targetCoordinate = place.coordinate
        targetTitle = place.title
        targetSubtitle = place.subtitle
        latitudeInput = place.coordinate.posixLatString
        longitudeInput = place.coordinate.posixLonString
        cameraSpanDelta = 0.018
        cameraRequestID = UUID()
        savePersistedState()
    }

    // MARK: - Teleport & Reset Execution (with Monetization & Developer Mode Checks)

    func teleportNow() {
        // 1. Validate coordinate fields
        guard let manualCoord = GeoCoordinate.parse("\(latitudeInput), \(longitudeInput)") else {
            status = StatusMessage(
                level: .error,
                title: "Invalid Coordinates",
                detail: "Check your Latitude (-90 to 90) and Longitude (-180 to 180) fields."
            )
            return
        }
        if manualCoord != targetCoordinate {
            targetCoordinate = manualCoord
        }

        // 2. Check target iOS devices
        let targetDevices = resolveTargetDevices()
        guard !targetDevices.isEmpty else {
            status = StatusMessage(
                level: .warning,
                title: "No iOS Device Selected",
                detail: "Connect an iPhone/iPad via USB or Wi-Fi, or select an iOS Simulator."
            )
            return
        }

        // 3. If the selected physical iPhone needs Developer Mode or Pairing, pop up the Setup Wizard!
        if let needsDevMode = targetDevices.first(where: {
            $0.kind == .physical && (!$0.developerModeEnabled || $0.connectionType == .unpaired)
        }) {
            selectedDeviceID = needsDevMode.id
            devModeActionMessage = nil
            showDeveloperModeSheet = true
            return
        }

        // 4. Enforce Free Trial ("Free Taste") / Credits / Subscription gate
        guard store.canPerformTeleport else {
            showPaywallSheet = true
            return
        }

        let destination = targetCoordinate
        let placeTitle = targetTitle
        let placeSubtitle = targetSubtitle

        isPerformingAction = true
        status = StatusMessage(
            level: .info,
            title: "Teleporting to \(placeTitle)…",
            detail: "Sending GPS override (\(destination.displayString)) to \(targetDevices.map(\.name).joined(separator: ", "))"
        )

        Task {
            var succeeded: [IOSDevice] = []
            var firstError: Error?

            for dev in targetDevices {
                do {
                    try await DeviceService.shared.teleport(device: dev, to: destination)
                    activeSimulations[dev.id] = destination
                    succeeded.append(dev)
                } catch {
                    if firstError == nil {
                        firstError = error
                    }
                }
            }

            isPerformingAction = false
            await refreshDevices(showIndicator: false)

            if !succeeded.isEmpty {
                // Deduct 1 free trial teleport or 1 paid credit ONLY after teleport actually succeeded
                store.recordSuccessfulTeleport()
                recordHistory(title: placeTitle, subtitle: placeSubtitle, coordinate: destination)
            }

            if let err = firstError {
                // Automatically pop up Developer Mode wizard if failure was due to Developer Mode
                if case DeviceActionError.developerModeRequired = err {
                    devModeActionMessage = (err.localizedDescription, true)
                    showDeveloperModeSheet = true
                }

                if succeeded.isEmpty {
                    status = StatusMessage(level: .error, title: "Teleport Failed", detail: err.localizedDescription)
                } else {
                    status = StatusMessage(
                        level: .warning,
                        title: "Teleported \(succeeded.count)/\(targetDevices.count) Devices",
                        detail: err.localizedDescription
                    )
                }
            } else {
                let names = succeeded.map(\.name).joined(separator: ", ")
                status = StatusMessage(
                    level: .success,
                    title: "Location Changed to \(placeTitle)",
                    detail: "\(names) → \(destination.displayString) (\(store.quotaBadgeText))"
                )
            }
        }
    }

    func quickTeleport(to coord: GeoCoordinate) {
        selectCoordinateOnMap(coord, recenter: false)
        teleportNow()
    }

    /// Restores real hardware GPS (ALWAYS free—never gated by paywall).
    func resetToRealGPS() {
        let targetDevices = resolveTargetDevices()
        guard !targetDevices.isEmpty else {
            status = StatusMessage(
                level: .warning,
                title: "No iOS Device Selected",
                detail: "Select a connected iPhone, iPad, or Simulator first."
            )
            return
        }

        isPerformingAction = true
        status = StatusMessage(
            level: .info,
            title: "Restoring Real Hardware GPS…",
            detail: "Clearing simulated location on \(targetDevices.map(\.name).joined(separator: ", "))"
        )

        Task {
            var clearedNames: [String] = []
            var firstError: String?

            for dev in targetDevices {
                do {
                    try await DeviceService.shared.clearSimulation(device: dev)
                    activeSimulations.removeValue(forKey: dev.id)
                    clearedNames.append(dev.name)
                } catch {
                    if firstError == nil { firstError = error.localizedDescription }
                }
            }

            isPerformingAction = false

            if let err = firstError, clearedNames.isEmpty {
                status = StatusMessage(level: .error, title: "Could Not Reset Location", detail: err)
            } else {
                status = StatusMessage(
                    level: .success,
                    title: "Restored Real GPS Location",
                    detail: "Cleared location simulation on \(clearedNames.joined(separator: ", "))."
                )
            }
        }
    }

    // MARK: - Developer Mode Wizard Actions

    func openDeveloperModeWizard() {
        devModeActionMessage = nil
        showDeveloperModeSheet = true
    }

    func triggerDeveloperModeFromMac(for device: IOSDevice) {
        isRunningDevModeAction = true
        devModeActionMessage = nil

        Task {
            do {
                let resultMessage = try await DeviceService.shared.enableOrRevealDeveloperMode(device: device)
                devModeActionMessage = (resultMessage, false)
                await refreshDevices(showIndicator: false)
            } catch {
                devModeActionMessage = (error.localizedDescription, true)
            }
            isRunningDevModeAction = false
        }
    }

    func rebootDeviceFromMac(_ device: IOSDevice) {
        isRunningDevModeAction = true
        devModeActionMessage = nil

        Task {
            do {
                try await DeviceService.shared.rebootPhysicalDevice(device: device)
                devModeActionMessage = ("Restarting \(device.name)… Once it turns back on, unlock it and tap 'Turn On' to confirm Developer Mode.", false)
            } catch {
                devModeActionMessage = (error.localizedDescription, true)
            }
            isRunningDevModeAction = false
        }
    }

    // MARK: - Simulator Helpers

    func bootSimulator(_ device: IOSDevice) {
        isPerformingAction = true
        status = StatusMessage(level: .info, title: "Booting \(device.name)…", detail: device.osVersion)
        Task {
            do {
                try await DeviceService.shared.bootSimulator(device: device)
                await refreshDevices(showIndicator: false)
                selectedDeviceID = device.id
                status = StatusMessage(level: .success, title: "\(device.name) Booted", detail: "Ready for GPS teleportation.")
            } catch {
                status = StatusMessage(level: .error, title: "Simulator Boot Failed", detail: error.localizedDescription)
            }
            isPerformingAction = false
        }
    }

    func openSimulatorMaps(_ device: IOSDevice) {
        let coord = activeSimulations[device.id] ?? targetCoordinate
        Task {
            do {
                try await DeviceService.shared.openAppleMapsOnSimulator(device: device, coordinate: coord)
            } catch {
                status = StatusMessage(level: .error, title: "Failed to Open Maps", detail: error.localizedDescription)
            }
        }
    }

    private func resolveTargetDevices() -> [IOSDevice] {
        if applyToAllConnected {
            let active = devices.filter { $0.isActivelyConnected }
            if !active.isEmpty { return active }
        }
        if let selected = selectedDevice {
            return [selected]
        }
        return []
    }

    // MARK: - Bonjour Companion Handler (Receives Wireless Commands from iOS App)

    private func setupBonjourCompanionBridge() {
        bonjourServer.onCommandReceived = { [weak self] request in
            let host = Host.current().localizedName ?? "Mac Companion"
            guard let self else {
                return BridgeCommandResponse(success: false, message: "Mac app unavailable.", hostName: host)
            }

            switch request.action {
            case .ping:
                return BridgeCommandResponse(success: true, message: "Connected to \(host)", hostName: host)

            case .teleport:
                guard let coord = request.coordinate, coord.isValid else {
                    return BridgeCommandResponse(success: false, message: "Invalid coordinates.", hostName: host)
                }
                let targets = self.resolveTargetDevices()
                guard let target = targets.first else {
                    return BridgeCommandResponse(success: false, message: "No iOS device connected on Mac.", hostName: host)
                }
                do {
                    try await DeviceService.shared.teleport(device: target, to: coord)
                    self.activeSimulations[target.id] = coord
                    self.selectCoordinateOnMap(coord, recenter: true)
                    self.recordHistory(title: request.placeTitle ?? "iOS Remote Teleport", subtitle: coord.displayString, coordinate: coord)
                    return BridgeCommandResponse(
                        success: true,
                        message: "Teleported \(target.name) to \(coord.displayString)",
                        hostName: host
                    )
                } catch {
                    if case DeviceActionError.developerModeRequired = error {
                        self.showDeveloperModeSheet = true
                    }
                    return BridgeCommandResponse(success: false, message: error.localizedDescription, hostName: host)
                }

            case .resetGPS:
                let targets = self.resolveTargetDevices()
                guard let target = targets.first else {
                    return BridgeCommandResponse(success: false, message: "No iOS device connected on Mac.", hostName: host)
                }
                do {
                    try await DeviceService.shared.clearSimulation(device: target)
                    self.activeSimulations.removeValue(forKey: target.id)
                    return BridgeCommandResponse(success: true, message: "Restored real GPS on \(target.name).", hostName: host)
                } catch {
                    return BridgeCommandResponse(success: false, message: error.localizedDescription, hostName: host)
                }
            }
        }
        bonjourServer.start()
    }

    // MARK: - Favorites, History, GPX Export & Clipboard

    func toggleFavoriteForCurrentTarget() {
        if let idx = favorites.firstIndex(where: { $0.coordinate.distanceMeters(to: targetCoordinate) < 8.0 }) {
            let removed = favorites.remove(at: idx)
            savePersistedState()
            status = StatusMessage(level: .info, title: "Removed from Favorites", detail: removed.title)
        } else {
            let spot = SavedSpot(
                title: targetTitle == "Locating address…" ? "Saved Spot" : targetTitle,
                subtitle: targetSubtitle,
                coordinate: targetCoordinate
            )
            favorites.insert(spot, at: 0)
            savePersistedState()
            status = StatusMessage(level: .success, title: "Saved to Favorites", detail: "\(spot.title) (\(spot.coordinate.displayString))")
        }
    }

    func saveCoordinateToFavorites(_ coord: GeoCoordinate) {
        Task {
            let info = await searchService.reverseGeocode(coordinate: coord)
            let spot = SavedSpot(title: info.title, subtitle: info.subtitle, coordinate: coord)
            if !favorites.contains(where: { $0.coordinate.distanceMeters(to: coord) < 8.0 }) {
                favorites.insert(spot, at: 0)
                savePersistedState()
            }
            status = StatusMessage(level: .success, title: "Saved to Favorites", detail: "\(spot.title) (\(coord.displayString))")
        }
    }

    func removeFavorite(_ spot: SavedSpot) {
        favorites.removeAll { $0.id == spot.id }
        savePersistedState()
    }

    func clearHistory() {
        history.removeAll()
        savePersistedState()
    }

    func copyCoordinate(_ coord: GeoCoordinate) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(coord.displayString, forType: .string)
        status = StatusMessage(level: .info, title: "Copied Coordinates", detail: coord.displayString)
    }

    private func recordHistory(title: String, subtitle: String, coordinate: GeoCoordinate) {
        history.removeAll { $0.coordinate.distanceMeters(to: coordinate) < 5.0 }
        let entry = SavedSpot(
            title: title == "Locating address…" ? "Pinned Location" : title,
            subtitle: subtitle,
            coordinate: coordinate,
            timestamp: Date()
        )
        history.insert(entry, at: 0)
        if history.count > 50 {
            history = Array(history.prefix(50))
        }
        savePersistedState()
    }

    // MARK: - Persistence

    private var stateFileURL: URL {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support")
        let folder = appSupport.appendingPathComponent("GeoTeleport", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent("state.json")
    }

    private func loadPersistedState() {
        guard let data = try? Data(contentsOf: stateFileURL),
              let decoded = try? JSONDecoder().decode(PersistedState.self, from: data)
        else { return }

        favorites = decoded.favorites
        history = decoded.history
        if let lastCoord = decoded.lastTarget, lastCoord.isValid {
            targetCoordinate = lastCoord
            latitudeInput = lastCoord.posixLatString
            longitudeInput = lastCoord.posixLonString
            targetTitle = decoded.lastTargetTitle ?? "Pinned Location"
            targetSubtitle = decoded.lastTargetSubtitle ?? lastCoord.displayString
        }
    }

    private func savePersistedState() {
        let state = PersistedState(
            favorites: favorites,
            history: history,
            lastTarget: targetCoordinate,
            lastTargetTitle: targetTitle,
            lastTargetSubtitle: targetSubtitle
        )
        if let data = try? JSONEncoder().encode(state) {
            try? data.write(to: stateFileURL, options: .atomic)
        }
    }
}
