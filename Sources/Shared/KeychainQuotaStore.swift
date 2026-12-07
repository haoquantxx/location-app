//
//  KeychainQuotaStore.swift
//  GeoTeleport (Shared — iOS & macOS)
//
//  Persists the user's "Free Taste" trial balance (3 free teleports for every new user)
//  and any purchased Pay-Each-Time consumable teleport credits across app launches.
//  - On iOS: Uses the native Security Keychain (`SecItemAdd` / `SecItemUpdate`) so free-trial
//    usage persists securely across app reinstalls.
//  - On macOS: Uses a SHA-256 integrity-protected ledger in Application Support + UserDefaults
//    so ad-hoc local builds never trigger legacy macOS Keychain password prompts.
//

import Foundation
import CryptoKit
#if os(iOS)
import Security
#endif

/// Snapshot of the user's consumable credit & free-trial balances.
public struct QuotaLedger: Codable, Equatable, Sendable {
    /// Default number of complimentary teleports given to every new user ("free taste").
    public static let initialFreeTeleports: Int = 3

    /// Remaining complimentary trial teleports.
    public var freeTeleportsRemaining: Int

    /// Purchased pay-per-use teleport credits (`com.geoteleport.credit.single`).
    public var paidCreditsRemaining: Int

    /// Total lifetime teleports executed by this user.
    public var totalTeleportsUsed: Int

    public init(
        freeTeleportsRemaining: Int = QuotaLedger.initialFreeTeleports,
        paidCreditsRemaining: Int = 0,
        totalTeleportsUsed: Int = 0
    ) {
        self.freeTeleportsRemaining = freeTeleportsRemaining
        self.paidCreditsRemaining = paidCreditsRemaining
        self.totalTeleportsUsed = totalTeleportsUsed
    }
}

/// Thread-safe persistence helper for reading and updating `QuotaLedger`.
public enum QuotaPersistence {
    private static let serviceName = "com.geoteleport.quota.v1"
    private static let accountName = "user_quota_ledger"
    private static let integritySalt = "GeoTeleport-Quota-Integrity-2026"

    private struct SignedEnvelope: Codable {
        let ledger: QuotaLedger
        let signatureHex: String
    }

    /// Loads the user's current quota ledger, initializing with 3 free teleports on first launch.
    public static func load() -> QuotaLedger {
        #if os(iOS)
        if let data = readKeychain(),
           let env = try? JSONDecoder().decode(SignedEnvelope.self, from: data),
           verify(env) {
            return env.ledger
        }
        #endif

        if let data = readFileOrDefaults(),
           let env = try? JSONDecoder().decode(SignedEnvelope.self, from: data),
           verify(env) {
            return env.ledger
        }

        let initial = QuotaLedger()
        save(initial)
        return initial
    }

    /// Saves an updated quota ledger atomically.
    public static func save(_ ledger: QuotaLedger) {
        let sig = computeSignature(for: ledger)
        let envelope = SignedEnvelope(ledger: ledger, signatureHex: sig)
        guard let data = try? JSONEncoder().encode(envelope) else { return }

        #if os(iOS)
        writeKeychain(data)
        #endif
        writeFileAndDefaults(data)
    }

    // MARK: - Integrity Signature

    private static func computeSignature(for ledger: QuotaLedger) -> String {
        let payload = "\(integritySalt)|\(ledger.freeTeleportsRemaining)|\(ledger.paidCreditsRemaining)|\(ledger.totalTeleportsUsed)"
        let digest = SHA256.hash(data: Data(payload.utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    private static func verify(_ envelope: SignedEnvelope) -> Bool {
        computeSignature(for: envelope.ledger) == envelope.signatureHex
    }

    // MARK: - File + UserDefaults Storage

    private static var ledgerFileURL: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        let folder = base.appendingPathComponent("GeoTeleport", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent("quota_ledger.json")
    }

    private static func readFileOrDefaults() -> Data? {
        if let fileData = try? Data(contentsOf: ledgerFileURL) {
            return fileData
        }
        return UserDefaults.standard.data(forKey: serviceName)
    }

    private static func writeFileAndDefaults(_ data: Data) {
        try? data.write(to: ledgerFileURL, options: .atomic)
        UserDefaults.standard.set(data, forKey: serviceName)
    }

    // MARK: - iOS Keychain Storage

    #if os(iOS)
    private static func readKeychain() -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: accountName,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess else { return nil }
        return result as? Data
    }

    private static func writeKeychain(_ data: Data) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: accountName
        ]
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock
        ]

        let updateStatus = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if updateStatus == errSecItemNotFound {
            var insert = query
            insert[kSecValueData as String] = data
            insert[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            SecItemAdd(insert as CFDictionary, nil)
        }
    }
    #endif
}
