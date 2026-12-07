import SwiftUI
import MapKit
#if canImport(GeoTeleportShared)
import GeoTeleportShared
#endif

/// Application entry point and compact macOS interface for the GeoTeleport controller.
@main
@MainActor
struct GeoTeleportApp: App {
    var body: some Scene {
        WindowGroup("GeoTeleport") {
            GeoTeleportWindow()
                .frame(minWidth: 900, minHeight: 620)
        }
    }
}

/// Connects the existing device, search, and location services to a visible SwiftUI window.
@MainActor
private struct GeoTeleportWindow: View {
    @StateObject private var model = MacViewModel()
    @State private var cameraPosition = MapCameraPosition.region(
        MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: 35.659494, longitude: 139.700556),
            span: MKCoordinateSpan(latitudeDelta: 0.025, longitudeDelta: 0.025)
        )
    )

    var body: some View {
        HStack(spacing: 0) {
            mapPanel
                .frame(maxWidth: .infinity, maxHeight: .infinity)

            Divider()

            controlsPanel
                .frame(width: 330)
        }
        .background(.background)
        .onChange(of: model.cameraRequestID) { _, _ in
            cameraPosition = .region(region(around: model.targetCoordinate))
        }
        .sheet(isPresented: $model.showPaywallSheet) {
            PaywallSheetView(store: model.store)
        }
        .alert("Developer Mode", isPresented: $model.showDeveloperModeSheet) {
            Button("OK", role: .cancel) { }
        } message: {
            Text(model.devModeActionMessage?.text ?? "Enable Developer Mode in the device’s Privacy & Security settings, then reconnect it.")
        }
    }

    private var mapPanel: some View {
        VStack(spacing: 0) {
            HStack {
                Image(systemName: "location.circle.fill")
                    .foregroundStyle(.blue)
                Text("GeoTeleport")
                    .font(.title2.weight(.semibold))
                Spacer()
                Text(model.store.quotaBadgeText)
                    .font(.caption.weight(.medium))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(.quaternary, in: Capsule())
            }
            .padding(16)

            MapReader { proxy in
                Map(position: $cameraPosition) {
                    Annotation(model.targetTitle, coordinate: model.targetCoordinate.clCoordinate) {
                        Image(systemName: "mappin.circle.fill")
                            .font(.title)
                            .foregroundStyle(.red)
                            .accessibilityLabel("Target location")
                    }

                    if let active = model.activeCoordinateForSelectedDevice {
                        Annotation("Simulated location", coordinate: active.clCoordinate) {
                            Image(systemName: "location.circle.fill")
                                .font(.title2)
                                .foregroundStyle(.blue)
                                .accessibilityLabel("Active simulated location")
                        }
                    }
                }
                .mapStyle(.standard)
                .onTapGesture { point in
                    guard let coordinate = proxy.convert(point, from: .local) else { return }
                    model.selectCoordinateOnMap(
                        GeoCoordinate(latitude: coordinate.latitude, longitude: coordinate.longitude)
                    )
                }
            }
            .accessibilityLabel("Map; click to choose a target location")
        }
    }

    private var controlsPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Target")
                .font(.headline)

            TextField("Search a place or enter coordinates", text: $model.searchQuery)
                .textFieldStyle(.roundedBorder)
                .onChange(of: model.searchQuery) { _, query in
                    model.onSearchQueryChanged(query)
                }
                .onSubmit(model.submitSearchQuery)

            if model.showSuggestions {
                ForEach(model.searchService.suggestions) { suggestion in
                    Button {
                        model.chooseSuggestion(suggestion)
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(suggestion.title)
                            if !suggestion.subtitle.isEmpty {
                                Text(suggestion.subtitle)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .buttonStyle(.plain)
                }
            }

            Text(model.targetTitle)
                .font(.subheadline.weight(.semibold))
            Text(model.targetSubtitle)
                .font(.caption)
                .foregroundStyle(.secondary)

            HStack {
                TextField("Latitude", text: $model.latitudeInput)
                    .textFieldStyle(.roundedBorder)
                TextField("Longitude", text: $model.longitudeInput)
                    .textFieldStyle(.roundedBorder)
            }
            .textFieldStyle(.roundedBorder)

            Button("Apply coordinates") {
                _ = model.applyManualCoordinateFields()
            }
            .frame(maxWidth: .infinity)

            Divider()

            HStack {
                Text("Device")
                    .font(.headline)
                Spacer()
                Button {
                    Task { await model.refreshDevices() }
                } label: {
                    Label("Refresh", systemImage: "arrow.clockwise")
                }
                .labelStyle(.iconOnly)
                .help("Refresh connected devices")
            }

            if model.devices.isEmpty {
                ContentUnavailableView(
                    "No devices found",
                    systemImage: "iphone.and.arrow.forward",
                    description: Text("Connect an iPhone or start an iOS Simulator, then refresh.")
                )
                .frame(maxHeight: 140)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(model.devices) { device in
                            Button {
                                model.selectedDeviceID = device.id
                            } label: {
                                HStack(spacing: 10) {
                                    Image(systemName: device.deviceSymbol)
                                        .frame(width: 22)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(device.name)
                                            .font(.subheadline.weight(.medium))
                                        Text(device.connectionType.badgeLabel)
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    if model.selectedDeviceID == device.id {
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundStyle(.blue)
                                    }
                                }
                                .padding(8)
                                .contentShape(RoundedRectangle(cornerRadius: 8))
                                .background(
                                    model.selectedDeviceID == device.id ? Color.accentColor.opacity(0.12) : .clear,
                                    in: RoundedRectangle(cornerRadius: 8)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .frame(maxHeight: 180)
            }

            HStack {
                Button("Teleport now") {
                    model.teleportNow()
                }
                .buttonStyle(.borderedProminent)
                .disabled(model.selectedDevice == nil || model.isPerformingAction)
                .keyboardShortcut(.return, modifiers: [.command])

                Button("Reset GPS") {
                    model.resetToRealGPS()
                }
                .disabled(model.selectedDevice == nil || model.isPerformingAction)
            }
            .frame(maxWidth: .infinity)

            Button(model.isCurrentTargetFavorited ? "Remove favorite" : "Save favorite") {
                model.toggleFavoriteForCurrentTarget()
            }
            .frame(maxWidth: .infinity)

            if let status = model.status {
                VStack(alignment: .leading, spacing: 4) {
                    Text(status.title)
                        .font(.subheadline.weight(.semibold))
                    if let detail = status.detail {
                        Text(detail)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(10)
                .background(.quaternary, in: RoundedRectangle(cornerRadius: 8))
                .accessibilityElement(children: .combine)
            }

            Spacer(minLength: 0)
        }
        .padding(16)
    }

    private func region(around coordinate: GeoCoordinate) -> MKCoordinateRegion {
        MKCoordinateRegion(
            center: coordinate.clCoordinate,
            span: MKCoordinateSpan(
                latitudeDelta: model.cameraSpanDelta,
                longitudeDelta: model.cameraSpanDelta
            )
        )
    }
}
