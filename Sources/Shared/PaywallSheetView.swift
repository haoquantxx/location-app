//
//  PaywallSheetView.swift
//  GeoTeleport (Shared — iOS & macOS)
//
//  Cross-platform StoreKit 2 Paywall UI presenting:
//  - Live "Free Taste" trial balance & remaining credits
//  - Option 1: Pay Each Time ($0.99 Consumable 1-Teleport Pass)
//  - Option 2: Monthly Subscription ($9.99/mo Auto-Renewable Unlimited Plan)
//  - Restore Purchases button & auto-renewal disclosures required by App Store Review Guidelines 3.1.1 & 3.1.2(c).
//

import SwiftUI
import StoreKit

public struct PaywallSheetView: View {
    @ObservedObject var store: StoreManager
    @Environment(\.dismiss) private var dismiss

    public init(store: StoreManager) {
        self.store = store
    }

    public var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                headerSection

                balanceBanner

                planCardsSection

                if let message = store.purchaseAlertMessage {
                    Text(message)
                        .font(.system(size: 12))
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .padding(10)
                        .frame(maxWidth: .infinity)
                        .background(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .fill(Color.orange.opacity(0.12))
                        )
                }

                footerComplianceSection
            }
            .padding(24)
        }
        #if os(macOS)
        .frame(width: 520, height: 610)
        #endif
    }

    // MARK: - Header

    private var headerSection: some View {
        VStack(spacing: 8) {
            ZStack {
                Circle()
                    .fill(
                        LinearGradient(
                            colors: [.blue, .cyan],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                    )
                    .frame(width: 60, height: 60)
                Image(systemName: store.isProSubscribed ? "crown.fill" : "globe.americas.fill")
                    .font(.system(size: 28, weight: .bold))
                    .foregroundStyle(.white)
            }

            Text(store.isProSubscribed ? "GeoTeleport Pro Active" : "Unlock GeoTeleport")
                .font(.system(size: 22, weight: .bold))

            Text(subtitleCopy)
                .font(.system(size: 13))
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
    }

    private var subtitleCopy: String {
        if store.isProSubscribed {
            return "You have unlimited GPS teleports across Mac and iOS."
        }
        if store.ledger.freeTeleportsRemaining > 0 {
            return "Every user gets \(QuotaLedger.initialFreeTeleports) free teleports to try everything out—then pay per teleport or go unlimited monthly."
        }
        return "You've used your \(QuotaLedger.initialFreeTeleports) free trial teleports! Pick Pay-Each-Time or Unlimited Monthly to keep teleporting."
    }

    // MARK: - Live Balance Pill

    private var balanceBanner: some View {
        HStack(spacing: 14) {
            balanceStat(
                label: "Free Trial Left",
                value: "\(store.ledger.freeTeleportsRemaining) / \(QuotaLedger.initialFreeTeleports)",
                tint: .green
            )
            Divider().frame(height: 28)
            balanceStat(
                label: "Paid Credits",
                value: "\(store.ledger.paidCreditsRemaining)",
                tint: .blue
            )
            Divider().frame(height: 28)
            balanceStat(
                label: "Monthly Pro",
                value: store.isProSubscribed ? "Active" : "Inactive",
                tint: store.isProSubscribed ? .purple : .secondary
            )
        }
        .padding(.vertical, 10)
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity)
        .background(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(Color.secondary.opacity(0.08))
        )
    }

    private func balanceStat(label: String, value: String, tint: Color) -> some View {
        VStack(spacing: 2) {
            Text(value)
                .font(.system(size: 14, weight: .bold, design: .rounded))
                .foregroundStyle(tint)
            Text(label)
                .font(.system(size: 10.5))
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    // MARK: - Purchase Option Cards

    private var planCardsSection: some View {
        VStack(spacing: 14) {
            // Option 1: Monthly Subscription (Best Value)
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 6) {
                            Text("Monthly Unlimited")
                                .font(.system(size: 16, weight: .bold))
                            Text("BEST VALUE")
                                .font(.system(size: 9, weight: .heavy))
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(Capsule().fill(Color.blue))
                                .foregroundStyle(.white)
                        }
                        Text("Unlimited teleports all month • Cancel anytime")
                            .font(.system(size: 12))
                            .foregroundStyle(.secondary)
                    }

                    Spacer()

                    VStack(alignment: .trailing, spacing: 0) {
                        Text(store.monthlySubscriptionProduct?.displayPrice ?? "$9.99")
                            .font(.system(size: 19, weight: .bold))
                        Text("per month")
                            .font(.system(size: 10))
                            .foregroundStyle(.secondary)
                    }
                }

                Button {
                    Task {
                        let ok = await store.purchaseMonthlySubscription()
                        if ok { dismiss() }
                    }
                } label: {
                    HStack {
                        if store.isPurchasing {
                            ProgressView().controlSize(.small)
                        }
                        Text(store.isProSubscribed ? "Subscribed ✓" : "Subscribe Monthly")
                            .fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 5)
                }
                .buttonStyle(.borderedProminent)
                .tint(.blue)
                .controlSize(.large)
                .disabled(store.isPurchasing || store.isProSubscribed)
            }
            .padding(16)
            .background(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(Color.blue.opacity(0.08))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(Color.blue.opacity(0.55), lineWidth: 1.5)
            )

            // Option 2: Pay Each Time (1 Teleport Consumable)
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Pay Each Time (1 Teleport)")
                            .font(.system(size: 15, weight: .bold))
                        Text("Adds +1 teleport credit • Never expires • No subscription")
                            .font(.system(size: 12))
                            .foregroundStyle(.secondary)
                    }

                    Spacer()

                    VStack(alignment: .trailing, spacing: 0) {
                        Text(store.singleCreditProduct?.displayPrice ?? "$0.99")
                            .font(.system(size: 18, weight: .bold))
                        Text("one-time")
                            .font(.system(size: 10))
                            .foregroundStyle(.secondary)
                    }
                }

                Button {
                    Task {
                        let ok = await store.purchaseSingleTeleport()
                        if ok { dismiss() }
                    }
                } label: {
                    Text("Buy 1 Teleport Credit")
                        .fontWeight(.semibold)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 5)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)
                .disabled(store.isPurchasing)
            }
            .padding(16)
            .background(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(Color.secondary.opacity(0.06))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(Color.primary.opacity(0.10), lineWidth: 1)
            )
        }
    }

    // MARK: - App Store Compliance Footer

    private var footerComplianceSection: some View {
        VStack(spacing: 10) {
            HStack(spacing: 18) {
                Button("Restore Purchases") {
                    Task { await store.restorePurchases() }
                }
                .buttonStyle(.plain)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(.blue)

                Link(
                    "Terms of Use (EULA)",
                    destination: URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!
                )
                .font(.system(size: 12))

                Button("Close") {
                    dismiss()
                }
                .buttonStyle(.plain)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(.secondary)
            }

            Text("Resetting back to your real hardware GPS is always free. Monthly Unlimited subscriptions auto-renew each month unless canceled at least 24 hours before the end of the current billing period in your Apple Account Settings.")
                .font(.system(size: 10))
                .foregroundStyle(.tertiary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}
