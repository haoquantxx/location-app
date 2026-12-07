//
//  StoreManager.swift
//  GeoTeleport (Shared — iOS & macOS)
//
//  Production StoreKit 2 In-App Purchase & Free-Trial ("Free Taste") Manager.
//
//  Monetization Model:
//  1. Free Taste: Every new user automatically receives 3 free teleports (`QuotaLedger.initialFreeTeleports`).
//     Note: Resetting back to real hardware GPS is ALWAYS free so users are never stranded.
//  2. Pay Each Time (Consumable IAP): `com.geoteleport.credit.single` grants +1 teleport credit per purchase.
//  3. Monthly Subscription (Auto-Renewable IAP): `com.geoteleport.pro.monthly` unlocks unlimited teleports
//     across all devices signed into the same Apple ID.
//

import Foundation
import StoreKit

@MainActor
public final class StoreManager: ObservableObject {
    public static let shared = StoreManager()

    // MARK: - App Store Connect Product Identifiers

    /// Consumable In-App Purchase: 1 Teleport Credit ("Pay Each Time").
    public static let singleTeleportProductID = "com.geoteleport.credit.single"

    /// Auto-Renewable Subscription: Unlimited Monthly Access.
    public static let monthlySubProductID = "com.geoteleport.pro.monthly"

    public static let allProductIDs: [String] = [
        singleTeleportProductID,
        monthlySubProductID
    ]

    // MARK: - Published State

    /// Loaded StoreKit 2 products fetched from Apple's servers (or `GeoTeleportProducts.storekit` in Xcode).
    @Published public private(set) var products: [Product] = []

    /// `true` when the user has an active, cryptographically verified Monthly Pro subscription.
    @Published public private(set) var isProSubscribed: Bool = false

    /// Tracks remaining free-trial teleports and pay-each-time credits.
    @Published public private(set) var ledger: QuotaLedger

    /// UI loading & error state for purchase buttons.
    @Published public var isPurchasing: Bool = false
    @Published public var purchaseAlertMessage: String?

    private var transactionUpdatesTask: Task<Void, Never>?

    // MARK: - Computed Convenience Properties

    public var singleCreditProduct: Product? {
        products.first { $0.id == Self.singleTeleportProductID }
    }

    public var monthlySubscriptionProduct: Product? {
        products.first { $0.id == Self.monthlySubProductID }
    }

    /// Returns `true` if the user is allowed to execute a teleport right now.
    public var canPerformTeleport: Bool {
        isProSubscribed || ledger.freeTeleportsRemaining > 0 || ledger.paidCreditsRemaining > 0
    }

    /// Concise badge text shown in the toolbar / sidebar (e.g. `"3 Free Left"`, `"2 Credits"`, `"Pro Unlimited"`).
    public var quotaBadgeText: String {
        if isProSubscribed {
            return "Pro Unlimited"
        }
        if ledger.freeTeleportsRemaining > 0 && ledger.paidCreditsRemaining > 0 {
            return "\(ledger.freeTeleportsRemaining) Free + \(ledger.paidCreditsRemaining) Paid"
        }
        if ledger.freeTeleportsRemaining > 0 {
            return "\(ledger.freeTeleportsRemaining) Free Left"
        }
        if ledger.paidCreditsRemaining > 0 {
            return "\(ledger.paidCreditsRemaining) Credit\(ledger.paidCreditsRemaining == 1 ? "" : "s")"
        }
        return "0 Teleports Left — Upgrade"
    }

    // MARK: - Initialization

    private init() {
        self.ledger = QuotaPersistence.load()
        self.transactionUpdatesTask = observeTransactionUpdates()

        Task {
            await loadProducts()
            await refreshPurchasedEntitlements()
        }
    }

    deinit {
        transactionUpdatesTask?.cancel()
    }

    // MARK: - Quota Consumption (Called Only After a Successful Teleport)

    /// Deducts 1 free trial teleport (first) or 1 paid credit (second) after a successful teleport.
    /// Does nothing if the user has an active Monthly Pro subscription.
    public func recordSuccessfulTeleport() {
        var updated = ledger
        updated.totalTeleportsUsed += 1

        if !isProSubscribed {
            if updated.freeTeleportsRemaining > 0 {
                updated.freeTeleportsRemaining -= 1
            } else if updated.paidCreditsRemaining > 0 {
                updated.paidCreditsRemaining -= 1
            }
        }

        ledger = updated
        QuotaPersistence.save(updated)
    }

    /// Grants paid consumable teleport credits and persists immediately.
    private func grantConsumableCredits(_ count: Int) {
        var updated = ledger
        updated.paidCreditsRemaining += count
        ledger = updated
        QuotaPersistence.save(updated)
    }

    // MARK: - StoreKit 2 Product Loading & Purchasing

    /// Fetches product metadata (localized title, price, billing period) from StoreKit 2.
    public func loadProducts() async {
        do {
            let fetched = try await Product.products(for: Self.allProductIDs)
            self.products = fetched.sorted { $0.price < $1.price }
        } catch {
            // Products may be unavailable if offline or before App Store Connect configuration
        }
    }

    /// Initiates an Apple StoreKit 2 purchase for the single-teleport pass.
    @discardableResult
    public func purchaseSingleTeleport() async -> Bool {
        if singleCreditProduct == nil {
            await loadProducts()
        }
        guard let product = singleCreditProduct else {
            purchaseAlertMessage = "StoreKit products are not configured yet. Open GeoTeleport.xcodeproj in Xcode with GeoTeleportProducts.storekit enabled (or register product ID '\(Self.singleTeleportProductID)' in App Store Connect) to process live Apple Pay / App Store payments."
            return false
        }
        return await purchase(product)
    }

    /// Initiates an Apple StoreKit 2 purchase for the Monthly Unlimited subscription.
    @discardableResult
    public func purchaseMonthlySubscription() async -> Bool {
        if monthlySubscriptionProduct == nil {
            await loadProducts()
        }
        guard let product = monthlySubscriptionProduct else {
            purchaseAlertMessage = "StoreKit products are not configured yet. Open GeoTeleport.xcodeproj in Xcode with GeoTeleportProducts.storekit enabled (or register product ID '\(Self.monthlySubProductID)' in App Store Connect) to process live Apple Pay / App Store subscriptions."
            return false
        }
        return await purchase(product)
    }

    /// Executes a StoreKit 2 purchase, verifies Apple's cryptographic JWS signature, and unlocks content.
    public func purchase(_ product: Product) async -> Bool {
        isPurchasing = true
        purchaseAlertMessage = nil
        defer { isPurchasing = false }

        do {
            let result = try await product.purchase()
            switch result {
            case .success(let verification):
                let transaction = try checkVerified(verification)
                await handleVerifiedTransaction(transaction)
                await transaction.finish()
                return true

            case .pending:
                purchaseAlertMessage = "Your purchase is pending approval (e.g., Ask to Buy). Credits will unlock automatically once approved."
                return false

            case .userCancelled:
                return false

            @unknown default:
                return false
            }
        } catch {
            purchaseAlertMessage = "Purchase failed: \(error.localizedDescription)"
            return false
        }
    }

    /// Syncs with the App Store to restore active subscriptions across devices (Required by App Store Review Guideline 3.1.1).
    public func restorePurchases() async {
        isPurchasing = true
        purchaseAlertMessage = nil
        defer { isPurchasing = false }

        do {
            try await AppStore.sync()
            await refreshPurchasedEntitlements()
            if isProSubscribed {
                purchaseAlertMessage = "Your GeoTeleport Pro Monthly subscription has been restored!"
            } else {
                purchaseAlertMessage = "No active subscription was found for this Apple ID. (Note: single-use consumable credits are tied to the device where they were purchased.)"
            }
        } catch {
            purchaseAlertMessage = "Restore failed: \(error.localizedDescription)"
        }
    }

    // MARK: - Entitlement Verification & Transaction Listener

    /// Checks `Transaction.currentEntitlements` to verify whether the Monthly Subscription is active.
    public func refreshPurchasedEntitlements() async {
        var activeSub = false

        for await verificationResult in Transaction.currentEntitlements {
            guard let transaction = try? checkVerified(verificationResult) else { continue }
            if transaction.productID == Self.monthlySubProductID && transaction.revocationDate == nil {
                activeSub = true
            }
        }

        self.isProSubscribed = activeSub
    }

    /// Listens continuously for StoreKit 2 transaction updates (renewals, refunds, family sharing, delayed approvals).
    private func observeTransactionUpdates() -> Task<Void, Never> {
        Task.detached(priority: .background) { [weak self] in
            for await verificationResult in Transaction.updates {
                guard let self else { break }
                if let transaction = try? self.checkVerifiedNonisolated(verificationResult) {
                    await self.handleVerifiedTransaction(transaction)
                    await transaction.finish()
                }
            }
        }
    }

    private func handleVerifiedTransaction(_ transaction: Transaction) async {
        switch transaction.productID {
        case Self.singleTeleportProductID:
            if transaction.revocationDate == nil {
                grantConsumableCredits(transaction.purchasedQuantity)
            }
        case Self.monthlySubProductID:
            await refreshPurchasedEntitlements()
        default:
            break
        }
    }

    private func checkVerified<T>(_ result: VerificationResult<T>) throws -> T {
        switch result {
        case .unverified(_, let error):
            throw error
        case .verified(let signedType):
            return signedType
        }
    }

    nonisolated private func checkVerifiedNonisolated<T>(_ result: VerificationResult<T>) throws -> T {
        switch result {
        case .unverified(_, let error):
            throw error
        case .verified(let signedType):
            return signedType
        }
    }
}
