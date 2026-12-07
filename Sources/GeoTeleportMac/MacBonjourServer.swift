//
//  MacBonjourServer.swift
//  GeoTeleportMac
//
//  Advertises a local-network Bonjour companion service (`_geoteleport._tcp`) using Apple's
//  `Network.framework`. When the GeoTeleport iOS app is running on the same Wi-Fi network,
//  it automatically discovers this Mac and can remotely request GPS teleports or resets.
//

import Foundation
import Network
#if canImport(GeoTeleportShared)
import GeoTeleportShared
#endif

@MainActor
final class MacBonjourServer {
    private var listener: NWListener?
    private let hostDisplayName: String = Host.current().localizedName ?? "Mac Companion"

    /// Callback invoked on the main actor when the iOS app requests an action.
    var onCommandReceived: ((BridgeCommandRequest) async -> BridgeCommandResponse)?

    func start() {
        guard listener == nil else { return }

        do {
            let params = NWParameters.tcp
            params.includePeerToPeer = true
            let nwListener = try NWListener(using: params)
            nwListener.service = NWListener.Service(
                name: hostDisplayName,
                type: RemoteBridgeConstants.bonjourServiceType
            )

            nwListener.newConnectionHandler = { [weak self] connection in
                Task { @MainActor in
                    self?.handleConnection(connection)
                }
            }

            nwListener.start(queue: .main)
            self.listener = nwListener
        } catch {
            // If Bonjour port binding fails, local Mac UI continues unaffected
        }
    }

    func stop() {
        listener?.cancel()
        listener = nil
    }

    private func handleConnection(_ connection: NWConnection) {
        connection.start(queue: .main)

        connection.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { [weak self] data, _, _, _ in
            guard let self, let data, !data.isEmpty else {
                connection.cancel()
                return
            }

            Task { @MainActor in
                let response: BridgeCommandResponse
                if let request = try? JSONDecoder().decode(BridgeCommandRequest.self, from: data),
                   let handler = self.onCommandReceived {
                    response = await handler(request)
                } else {
                    response = BridgeCommandResponse(
                        success: false,
                        message: "Invalid bridge command payload.",
                        hostName: self.hostDisplayName
                    )
                }

                if let encoded = try? JSONEncoder().encode(response) {
                    connection.send(content: encoded, completion: .contentProcessed { _ in
                        connection.cancel()
                    })
                } else {
                    connection.cancel()
                }
            }
        }
    }
}
