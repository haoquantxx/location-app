//
//  DeviceService.swift
//  GeoTeleportMac
//
//  Communicates with connected iPhones, iPads, and iOS Simulators on macOS using Apple's
//  official CoreDevice (`xcrun devicectl`), Simulator (`xcrun simctl`), and optional
//  AMFI (`pymobiledevice3 amfi`) developer interfaces.
//

import Foundation
import AppKit
#if canImport(GeoTeleportShared)
import GeoTeleportShared
#endif

// MARK: - macOS Device Discovery Models

public enum DeviceKind: String, Codable, Sendable {
    case physical
    case simulator
}

public enum DeviceConnectionType: String, Codable, Sendable {
    case usb
    case wifi
    case unpaired
    case pairedStandby
    case simulatorBooted
    case simulatorShutdown

    public var badgeLabel: String {
        switch self {
        case .usb: return "USB Connected"
        case .wifi: return "Wi-Fi Connected"
        case .unpaired: return "Unpaired (Tap Trust)"
        case .pairedStandby: return "Paired (Standby)"
        case .simulatorBooted: return "Booted Simulator"
        case .simulatorShutdown: return "Shutdown"
        }
    }

    public var sfSymbol: String {
        switch self {
        case .usb: return "cable.connector.horizontal"
        case .wifi: return "wifi"
        case .unpaired: return "lock.iphone"
        case .pairedStandby: return "antenna.radiowaves.left.and.right"
        case .simulatorBooted: return "laptopcomputer.and.iphone"
        case .simulatorShutdown: return "power.circle"
        }
    }
}

/// Represents a discovered physical iPhone/iPad or an installed iOS Simulator.
public struct IOSDevice: Identifiable, Equatable, Hashable, Sendable {
    public let id: String
    public let udid: String
    public let coreDeviceIdentifier: String?
    public let name: String
    public let modelName: String
    public let osVersion: String
    public let deviceFamily: String
    public let kind: DeviceKind
    public let connectionType: DeviceConnectionType
    public let developerModeEnabled: Bool
    public let supportsSimulateLocation: Bool

    public var isActivelyConnected: Bool {
        switch connectionType {
        case .usb, .wifi, .simulatorBooted:
            return true
        case .unpaired, .pairedStandby, .simulatorShutdown:
            return false
        }
    }

    public var deviceSymbol: String {
        if deviceFamily.localizedCaseInsensitiveContains("iPad") || modelName.localizedCaseInsensitiveContains("iPad") {
            return kind == .physical ? "ipad.gen2" : "ipad"
        }
        return kind == .physical ? "iphone.gen3" : "iphone"
    }
}

// MARK: - Errors & Subprocess Output

public enum DeviceActionError: LocalizedError {
    case invalidCoordinates
    case developerModeRequired(String)
    case commandFailed(String)

    public var errorDescription: String? {
        switch self {
        case .invalidCoordinates:
            return "Invalid GPS coordinates. Latitude must be between -90 and 90, and Longitude between -180 and 180."
        case .developerModeRequired(let message):
            return message
        case .commandFailed(let message):
            return message
        }
    }
}

private struct CommandOutput: Sendable {
    let exitCode: Int32
    let stdout: Data
    let stderr: Data

    var stdoutString: String {
        String(data: stdout, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    }

    var stderrString: String {
        String(data: stderr, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    }
}

// MARK: - DeviceService Actor

public actor DeviceService {
    public static let shared = DeviceService()

    /// Runs an external developer CLI command off the main thread while draining stdout and stderr
    /// pipes concurrently so large JSON outputs never block on macOS's 64 KB kernel pipe buffer.
    private func runCommand(_ executable: String, arguments: [String]) async throws -> CommandOutput {
        try await withCheckedThrowingContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                let process = Process()
                process.executableURL = URL(fileURLWithPath: executable)
                process.arguments = arguments

                var env = ProcessInfo.processInfo.environment
                let extraPaths = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
                if let existing = env["PATH"], !existing.isEmpty {
                    env["PATH"] = "\(extraPaths):\(existing)"
                } else {
                    env["PATH"] = extraPaths
                }
                process.environment = env

                let outPipe = Pipe()
                let errPipe = Pipe()
                process.standardOutput = outPipe
                process.standardError = errPipe

                var outData = Data()
                var errData = Data()
                let group = DispatchGroup()

                group.enter()
                DispatchQueue.global(qos: .userInitiated).async {
                    outData = outPipe.fileHandleForReading.readDataToEndOfFile()
                    group.leave()
                }

                group.enter()
                DispatchQueue.global(qos: .userInitiated).async {
                    errData = errPipe.fileHandleForReading.readDataToEndOfFile()
                    group.leave()
                }

                do {
                    try process.run()
                    process.waitUntilExit()
                    group.wait()
                    continuation.resume(returning: CommandOutput(
                        exitCode: process.terminationStatus,
                        stdout: outData,
                        stderr: errData
                    ))
                } catch {
                    group.wait()
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    // MARK: - Device Discovery

    /// Discovers both physical iPhones/iPads (`devicectl`) and iOS Simulators (`simctl`) in parallel.
    public func discoverDevices() async -> [IOSDevice] {
        async let physicalTask = fetchPhysicalDevices()
        async let simulatorTask = fetchSimulators()

        let physical = await physicalTask
        let simulators = await simulatorTask

        return (physical + simulators).sorted { lhs, rhs in
            let lRank = sortRank(for: lhs)
            let rRank = sortRank(for: rhs)
            if lRank != rRank { return lRank < rRank }
            return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
        }
    }

    private func sortRank(for device: IOSDevice) -> Int {
        switch device.connectionType {
        case .usb: return 0
        case .wifi: return 1
        case .unpaired: return 2
        case .simulatorBooted: return 3
        case .pairedStandby: return 4
        case .simulatorShutdown: return 5
        }
    }

    private func fetchPhysicalDevices() async -> [IOSDevice] {
        let tempURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("geoteleport_devices_\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: tempURL) }

        do {
            _ = try await runCommand(
                "/usr/bin/xcrun",
                arguments: [
                    "devicectl", "list", "devices",
                    "--omit-deprecated-fields-in-json",
                    "--timeout=8",
                    "--json-output=\(tempURL.path)"
                ]
            )

            guard let data = try? Data(contentsOf: tempURL),
                  let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let result = root["result"] as? [String: Any],
                  let rawDevices = result["devices"] as? [[String: Any]]
            else {
                return []
            }

            var parsed: [IOSDevice] = []
            for item in rawDevices {
                guard let coreID = item["identifier"] as? String else { continue }
                let props = item["properties"] as? [String: Any] ?? [:]
                let hardware = props["hardware"] as? [String: Any] ?? [:]
                let connection = props["connection"] as? [String: Any] ?? [:]
                let software = props["software"] as? [String: Any] ?? [:]
                let state = props["state"] as? [String: Any] ?? [:]

                guard (hardware["reality"] as? String) == "physical" else { continue }

                let platform = (hardware["platform"] as? String) ?? ""
                let deviceType = (hardware["deviceType"] as? String) ?? ""
                let isIOSFamily = platform.localizedCaseInsensitiveContains("iOS") ||
                                  platform.localizedCaseInsensitiveContains("iPad") ||
                                  deviceType.localizedCaseInsensitiveContains("iPhone") ||
                                  deviceType.localizedCaseInsensitiveContains("iPad")
                guard isIOSFamily else { continue }

                let udid = (hardware["udid"] as? String) ?? coreID
                let name = (state["name"] as? String) ?? (hardware["marketingName"] as? String) ?? "iOS Device"
                let marketingName = (hardware["marketingName"] as? String) ?? (hardware["productType"] as? String) ?? deviceType

                var osVersion = "iOS"
                if let osDict = software["osVersionNumber"] as? [String: Any],
                   let verStr = osDict["stringValue"] as? String {
                    let prefix = deviceType.localizedCaseInsensitiveContains("iPad") ? "iPadOS" : "iOS"
                    osVersion = "\(prefix) \(verStr)"
                }

                let connState = (connection["state"] as? String) ?? ""
                let pairingState = (connection["pairingState"] as? String) ?? ""
                let transport = (connection["transportType"] as? String) ?? ""

                let connectionType: DeviceConnectionType
                if pairingState == "unpaired" && (transport == "wired" || connState == "connected" || connState == "available") {
                    connectionType = .unpaired
                } else if connState == "connected" {
                    connectionType = (transport == "wired") ? .usb : .wifi
                } else if pairingState == "paired" {
                    connectionType = .pairedStandby
                } else if transport == "wired" {
                    connectionType = .unpaired
                } else {
                    continue
                }

                var devModeEnabled = false
                if let devStatus = state["developerModeStatus"] as? [String: Any] {
                    devModeEnabled = devStatus["enabled"] != nil
                } else if let devStatusStr = state["developerModeStatus"] as? String {
                    devModeEnabled = devStatusStr.localizedCaseInsensitiveContains("enabled")
                } else if connectionType == .pairedStandby {
                    devModeEnabled = true
                }

                let capabilities = (item["capabilities"] as? [[String: Any]]) ?? []
                let hasSimCap = capabilities.contains { cap in
                    guard let feat = cap["featureIdentifier"] as? String else { return false }
                    return feat.localizedCaseInsensitiveContains("simulatelocation")
                }

                parsed.append(IOSDevice(
                    id: udid,
                    udid: udid,
                    coreDeviceIdentifier: coreID,
                    name: name,
                    modelName: marketingName,
                    osVersion: osVersion,
                    deviceFamily: deviceType.isEmpty ? "iPhone" : deviceType,
                    kind: .physical,
                    connectionType: connectionType,
                    developerModeEnabled: (connectionType != .unpaired) && (devModeEnabled || hasSimCap),
                    supportsSimulateLocation: hasSimCap || devModeEnabled
                ))
            }

            return parsed
        } catch {
            return []
        }
    }

    private func fetchSimulators() async -> [IOSDevice] {
        do {
            let output = try await runCommand(
                "/usr/bin/xcrun",
                arguments: ["simctl", "list", "devices", "available", "-j"]
            )
            guard output.exitCode == 0,
                  let root = try? JSONSerialization.jsonObject(with: output.stdout) as? [String: Any],
                  let devicesByRuntime = root["devices"] as? [String: [[String: Any]]]
            else {
                return []
            }

            var simulators: [IOSDevice] = []
            for (runtimeKey, runtimeDevices) in devicesByRuntime {
                guard runtimeKey.localizedCaseInsensitiveContains("iOS") else { continue }
                let osLabel = formatSimulatorRuntime(runtimeKey)

                for sim in runtimeDevices {
                    let isAvailable = (sim["isAvailable"] as? Bool) ?? true
                    guard isAvailable,
                          let udid = sim["udid"] as? String,
                          let name = sim["name"] as? String
                    else { continue }

                    let isBooted = ((sim["state"] as? String) == "Booted")
                    let family = name.localizedCaseInsensitiveContains("iPad") ? "iPad" : "iPhone"

                    simulators.append(IOSDevice(
                        id: udid,
                        udid: udid,
                        coreDeviceIdentifier: udid,
                        name: name,
                        modelName: "Simulator",
                        osVersion: osLabel,
                        deviceFamily: family,
                        kind: .simulator,
                        connectionType: isBooted ? .simulatorBooted : .simulatorShutdown,
                        developerModeEnabled: true,
                        supportsSimulateLocation: true
                    ))
                }
            }
            return simulators
        } catch {
            return []
        }
    }

    private func formatSimulatorRuntime(_ runtimeIdentifier: String) -> String {
        guard let lastPart = runtimeIdentifier.split(separator: ".").last else {
            return "iOS Simulator"
        }
        let str = String(lastPart)
        if str.hasPrefix("iOS-") {
            return "iOS " + str.dropFirst(4).replacingOccurrences(of: "-", with: ".")
        }
        return str.replacingOccurrences(of: "-", with: " ")
    }

    // MARK: - Teleport & Reset Location

    /// Overrides the GPS coordinates on the target iPhone, iPad, or Simulator.
    public func teleport(device: IOSDevice, to coordinate: GeoCoordinate) async throws {
        guard coordinate.isValid else {
            throw DeviceActionError.invalidCoordinates
        }

        switch device.kind {
        case .physical:
            try await setPhysicalDeviceLocation(device: device, coordinate: coordinate)
        case .simulator:
            try await setSimulatorLocation(device: device, coordinate: coordinate)
        }
    }

    /// Stops any active GPS simulation and restores real hardware GPS readings.
    public func clearSimulation(device: IOSDevice) async throws {
        switch device.kind {
        case .physical:
            try await clearPhysicalDeviceLocation(device: device)
        case .simulator:
            try await clearSimulatorLocation(device: device)
        }
    }

    private func setPhysicalDeviceLocation(device: IOSDevice, coordinate: GeoCoordinate) async throws {
        let targetID = device.coreDeviceIdentifier ?? device.udid
        let tempURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("geoteleport_set_\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: tempURL) }

        // IMPORTANT: `--latitude=value` and `--longitude=value` MUST use `=` assignment syntax
        // so negative coordinates (Southern/Western Hemispheres) are not parsed as CLI flags.
        let output = try await runCommand(
            "/usr/bin/xcrun",
            arguments: [
                "devicectl", "device", "simulate", "location", "coordinate",
                "--device=\(targetID)",
                "--latitude=\(coordinate.posixLatString)",
                "--longitude=\(coordinate.posixLonString)",
                "--timeout=15",
                "--json-output=\(tempURL.path)"
            ]
        )

        if let jsonError = extractDevicectlError(from: tempURL) {
            throw classifyError(jsonError, device: device)
        }

        if output.exitCode != 0 {
            if let pmdPath = findPymobiledevice3() {
                let fallback = try await runCommand(
                    pmdPath,
                    arguments: [
                        "developer", "dvt", "simulate-location", "set",
                        "--udid", device.udid,
                        "--", coordinate.posixLatString, coordinate.posixLonString
                    ]
                )
                if fallback.exitCode == 0 { return }
            }
            let rawErr = output.stderrString.isEmpty ? output.stdoutString : output.stderrString
            throw classifyError(rawErr, device: device)
        }
    }

    private func clearPhysicalDeviceLocation(device: IOSDevice) async throws {
        let targetID = device.coreDeviceIdentifier ?? device.udid
        let tempURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("geoteleport_clear_\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: tempURL) }

        let output = try await runCommand(
            "/usr/bin/xcrun",
            arguments: [
                "devicectl", "device", "simulate", "location", "clear",
                "--device=\(targetID)",
                "--timeout=15",
                "--json-output=\(tempURL.path)"
            ]
        )

        if let jsonError = extractDevicectlError(from: tempURL) {
            throw classifyError(jsonError, device: device)
        }

        if output.exitCode != 0 {
            if let pmdPath = findPymobiledevice3() {
                let fallback = try await runCommand(
                    pmdPath,
                    arguments: ["developer", "dvt", "simulate-location", "clear", "--udid", device.udid]
                )
                if fallback.exitCode == 0 { return }
            }
            let rawErr = output.stderrString.isEmpty ? output.stdoutString : output.stderrString
            throw classifyError(rawErr, device: device)
        }
    }

    private func setSimulatorLocation(device: IOSDevice, coordinate: GeoCoordinate) async throws {
        if device.connectionType == .simulatorShutdown {
            try await bootSimulator(device: device)
        }
        let pair = "\(coordinate.posixLatString),\(coordinate.posixLonString)"
        let output = try await runCommand(
            "/usr/bin/xcrun",
            arguments: ["simctl", "location", device.udid, "set", pair]
        )
        if output.exitCode != 0 {
            throw DeviceActionError.commandFailed(output.stderrString.isEmpty ? "Failed to set Simulator location." : output.stderrString)
        }
    }

    private func clearSimulatorLocation(device: IOSDevice) async throws {
        let output = try await runCommand(
            "/usr/bin/xcrun",
            arguments: ["simctl", "location", device.udid, "clear"]
        )
        if output.exitCode != 0 {
            throw DeviceActionError.commandFailed(output.stderrString.isEmpty ? "Failed to clear Simulator location." : output.stderrString)
        }
    }

    // MARK: - Simulator Helpers

    public func bootSimulator(device: IOSDevice) async throws {
        let output = try await runCommand(
            "/usr/bin/xcrun",
            arguments: ["simctl", "boot", device.udid]
        )
        if output.exitCode != 0 && output.exitCode != 149 && !output.stderrString.localizedCaseInsensitiveContains("Booted") {
            throw DeviceActionError.commandFailed(output.stderrString.isEmpty ? "Unable to boot simulator." : output.stderrString)
        }
        _ = try? await runCommand("/usr/bin/open", arguments: ["-a", "Simulator"])
    }

    public func openAppleMapsOnSimulator(device: IOSDevice, coordinate: GeoCoordinate) async throws {
        if device.connectionType == .simulatorShutdown {
            try await bootSimulator(device: device)
        }
        let url = "maps://?ll=\(coordinate.posixLatString),\(coordinate.posixLonString)&q=Simulated%20GPS"
        _ = try await runCommand("/usr/bin/xcrun", arguments: ["simctl", "openurl", device.udid, url])
        _ = try? await runCommand("/usr/bin/open", arguments: ["-a", "Simulator"])
    }

    // MARK: - Developer Mode Auto-Enable & Reveal

    /// Pairs the iPhone if needed, attempts automatic Developer Mode enablement via AMFI,
    /// and unhides the Developer Mode switch in iOS Settings if protected by a passcode.
    public func enableOrRevealDeveloperMode(device: IOSDevice) async throws -> String {
        let targetID = device.coreDeviceIdentifier ?? device.udid

        if device.connectionType == .unpaired {
            let pairTemp = FileManager.default.temporaryDirectory
                .appendingPathComponent("geoteleport_pair_\(UUID().uuidString).json")
            defer { try? FileManager.default.removeItem(at: pairTemp) }

            _ = try? await runCommand(
                "/usr/bin/xcrun",
                arguments: [
                    "devicectl", "manage", "pair",
                    "--device=\(targetID)",
                    "--timeout=25",
                    "--json-output=\(pairTemp.path)"
                ]
            )
        }

        if let pmdPath = findPymobiledevice3() {
            let statusOut = try? await runCommand(
                pmdPath,
                arguments: ["amfi", "developer-mode-status", "--udid=\(device.udid)"]
            )
            if statusOut?.stdoutString.localizedCaseInsensitiveContains("true") == true {
                return "Developer Mode is already ON for \(device.name)! You can close this window and click Teleport Now."
            }

            // Force-reveal the hidden Developer Mode switch in Settings -> Privacy & Security
            let revealOut = try await runCommand(
                pmdPath,
                arguments: ["amfi", "reveal-developer-mode", "--udid=\(device.udid)"]
            )

            // Attempt automatic enablement (succeeds completely if no passcode is set on the iPhone)
            let enableOut = try await runCommand(
                pmdPath,
                arguments: ["amfi", "enable-developer-mode", "--udid=\(device.udid)"]
            )

            if enableOut.exitCode == 0 {
                return "Developer Mode has been enabled automatically by your Mac! Wait for \(device.name) to finish restarting."
            }

            let combinedErr = "\(enableOut.stderrString) \(enableOut.stdoutString)"
            if combinedErr.localizedCaseInsensitiveContains("passcode") || revealOut.exitCode == 0 {
                return "We revealed the hidden Developer Mode menu on \(device.name)! Because your iPhone has a Lock Screen passcode, Apple requires final confirmation on your phone: open Settings → Privacy & Security → Developer Mode, toggle it ON, and tap Restart."
            }
        }

        // Fallback: CoreDevice pairing alone also reveals Developer Mode in iOS Settings
        let pairTemp = FileManager.default.temporaryDirectory
            .appendingPathComponent("geoteleport_pair2_\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: pairTemp) }

        let pairOut = try await runCommand(
            "/usr/bin/xcrun",
            arguments: [
                "devicectl", "manage", "pair",
                "--device=\(targetID)",
                "--timeout=20",
                "--json-output=\(pairTemp.path)"
            ]
        )

        if pairOut.exitCode == 0 || device.connectionType != .unpaired {
            return "Developer Mode visibility has been triggered on \(device.name). Now open Settings → Privacy & Security → Developer Mode on your iPhone, toggle it ON, and tap Restart."
        } else {
            let err = extractDevicectlError(from: pairTemp) ?? pairOut.stderrString
            throw DeviceActionError.commandFailed(err.isEmpty ? "Please unlock \(device.name), tap 'Trust This Computer', and try again." : err)
        }
    }

    /// Remotely triggers a device restart from the Mac via `devicectl device reboot`.
    public func rebootPhysicalDevice(device: IOSDevice) async throws {
        let targetID = device.coreDeviceIdentifier ?? device.udid
        let tempURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("geoteleport_reboot_\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: tempURL) }

        let output = try await runCommand(
            "/usr/bin/xcrun",
            arguments: [
                "devicectl", "device", "reboot",
                "--device=\(targetID)",
                "--timeout=15",
                "--json-output=\(tempURL.path)"
            ]
        )
        if let jsonErr = extractDevicectlError(from: tempURL) {
            throw DeviceActionError.commandFailed(jsonErr)
        }
        if output.exitCode != 0 {
            throw DeviceActionError.commandFailed(output.stderrString.isEmpty ? "Unable to restart \(device.name)." : output.stderrString)
        }
    }

    // MARK: - Error Classification

    private func extractDevicectlError(from jsonFile: URL) -> String? {
        guard let data = try? Data(contentsOf: jsonFile),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return nil }

        if let info = root["info"] as? [String: Any],
           (info["outcome"] as? String) == "success" {
            return nil
        }

        if let errorObj = root["error"] as? [String: Any] {
            var messages: [String] = []
            collectLocalizedDescriptions(from: errorObj, into: &messages)
            if !messages.isEmpty {
                return messages.joined(separator: " — ")
            }
        }
        return nil
    }

    private func collectLocalizedDescriptions(from dict: [String: Any], into results: inout [String]) {
        if let userInfo = dict["userInfo"] as? [String: Any] {
            for key in ["NSLocalizedDescription", "NSLocalizedFailureReason", "NSLocalizedRecoverySuggestion"] {
                if let valDict = userInfo[key] as? [String: Any],
                   let str = valDict["string"] as? String,
                   !str.isEmpty, !results.contains(str) {
                    results.append(str)
                } else if let str = userInfo[key] as? String,
                          !str.isEmpty, !results.contains(str) {
                    results.append(str)
                }
            }
            if let underlying = userInfo["NSUnderlyingError"] as? [String: Any],
               let innerErr = underlying["error"] as? [String: Any] {
                collectLocalizedDescriptions(from: innerErr, into: &results)
            }
        }
    }

    private func classifyError(_ raw: String, device: IOSDevice) -> DeviceActionError {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if !device.developerModeEnabled ||
           device.connectionType == .unpaired ||
           trimmed.localizedCaseInsensitiveContains("Developer Mode") ||
           trimmed.localizedCaseInsensitiveContains("unpaired") ||
           trimmed.localizedCaseInsensitiveContains("prohibited") {
            return .developerModeRequired(
                "Developer Mode must be enabled on \(device.name) before simulating GPS locations. (\(trimmed))"
            )
        }
        if trimmed.localizedCaseInsensitiveContains("locked") || trimmed.localizedCaseInsensitiveContains("passcode") {
            return .commandFailed("\(device.name) is locked. Unlock your iPhone screen and click Teleport Now again. (\(trimmed))")
        }
        if trimmed.isEmpty {
            return .commandFailed("Could not communicate with \(device.name). Make sure it is unlocked, trusted, and connected.")
        }
        return .commandFailed(trimmed)
    }

    private func findPymobiledevice3() -> String? {
        let appSupportVenv = URL(fileURLWithPath: NSHomeDirectory())
            .appendingPathComponent("Library/Application Support/GeoTeleport/pyvenv/bin/pymobiledevice3")
            .path
        let candidates = [
            appSupportVenv,
            "/opt/homebrew/bin/pymobiledevice3",
            "/usr/local/bin/pymobiledevice3"
        ]
        return candidates.first { FileManager.default.isExecutableFile(atPath: $0) }
    }
}
