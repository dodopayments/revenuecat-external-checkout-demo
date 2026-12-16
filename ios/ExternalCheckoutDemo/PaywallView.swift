import RevenueCat
import SwiftUI

/// The current offering's packages, each with a "Buy on the web" button.
struct PaywallView: View {
    let offering: Offering?
    let isLoading: Bool
    let errorMessage: String?
    let isPro: Bool
    let activeProductID: String?
    let onBuy: (Package) -> Void
    let onRetry: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                Text("Go Pro")
                    .font(.system(.title, design: .rounded, weight: .bold))
                Text("Check out on the web with Dodo Payments. Pro unlocks here once RevenueCat records the purchase.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 4)

            content
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("paywall")
    }

    @ViewBuilder
    private var content: some View {
        if let packages = offering?.availablePackages, !packages.isEmpty {
            ForEach(packages, id: \.identifier) { package in
                PackageCard(
                    package: package,
                    isActive: package.storeProduct.productIdentifier == activeProductID,
                    isPro: isPro,
                    onBuy: { onBuy(package) }
                )
            }
        } else if isLoading {
            HStack(spacing: 10) {
                ProgressView()
                Text("Loading offering...")
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, minHeight: 140)
            .accessibilityIdentifier("paywall.loading")
        } else {
            VStack(spacing: 12) {
                Image(systemName: "exclamationmark.triangle")
                    .font(.title2)
                    .foregroundStyle(.orange)
                Text(errorMessage ?? "No packages to show.")
                    .font(.subheadline)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("paywall.error")
                Button("Try again", action: onRetry)
                    .buttonStyle(.bordered)
                    .accessibilityIdentifier("paywall.retry")
            }
            .frame(maxWidth: .infinity, minHeight: 140)
            .padding(20)
            .background(cardBackground)
        }
    }
}

private struct PackageCard: View {
    let package: Package
    let isActive: Bool
    let isPro: Bool
    let onBuy: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        Text(title)
                            .font(.headline)
                            .accessibilityIdentifier("package.\(package.identifier).title")
                        if isActive {
                            Text("ACTIVE")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(.green)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(Capsule().fill(Color.green.opacity(0.15)))
                                .accessibilityIdentifier("package.\(package.identifier).active")
                        }
                    }
                    Text(Self.periodDescription(for: package))
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .accessibilityIdentifier("package.\(package.identifier).period")
                }

                Spacer(minLength: 0)

                Text(package.storeProduct.localizedPriceString)
                    .font(.system(.title3, design: .rounded, weight: .semibold))
                    .monospacedDigit()
                    .accessibilityIdentifier("package.\(package.identifier).price")
            }

            Button(action: onBuy) {
                Label(isPro ? "Unlocked" : "Buy on the web", systemImage: isPro ? "checkmark" : "safari")
                    .font(.body.weight(.semibold))
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(isPro)
            .accessibilityHint("Opens the RevenueCat Web Purchase Link for this package")
            .accessibilityIdentifier("package.\(package.identifier).buy")
        }
        .padding(18)
        .background(cardBackground)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("package.\(package.identifier)")
    }

    private var title: String {
        let productTitle = package.storeProduct.localizedTitle
        if !productTitle.isEmpty { return productTitle }
        return switch package.packageType {
        case .lifetime: "Lifetime"
        case .annual: "Annual"
        case .monthly: "Monthly"
        case .weekly: "Weekly"
        default: package.identifier
        }
    }

    static func periodDescription(for package: Package) -> String {
        guard package.packageType != .lifetime,
              let period = package.storeProduct.subscriptionPeriod else {
            return "One-time purchase · lifetime access"
        }
        let unit = switch period.unit {
        case .day: "day"
        case .week: "week"
        case .month: "month"
        case .year: "year"
        @unknown default: "period"
        }
        return period.value == 1
            ? "Billed every \(unit) · auto-renews"
            : "Billed every \(period.value) \(unit)s · auto-renews"
    }
}

private var cardBackground: some View {
    RoundedRectangle(cornerRadius: 22, style: .continuous)
        .fill(Color(.secondarySystemGroupedBackground))
}
