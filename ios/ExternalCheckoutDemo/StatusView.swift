import RevenueCat
import SwiftUI

/// The `pro` entitlement state, big and obvious, plus the App User ID the purchase is attributed to.
struct StatusView: View {
    let entitlementID: String
    let entitlement: EntitlementInfo?
    let appUserID: String
    let isRefreshing: Bool
    let onRefresh: () -> Void
    let onReset: () -> Void

    @State private var copied = false

    private var isUnlocked: Bool { entitlement?.isActive == true }
    private var tint: Color { isUnlocked ? .green : .secondary }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            header
            details
            Divider()
            identity
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .fill(Color(.secondarySystemGroupedBackground))
                .overlay {
                    RoundedRectangle(cornerRadius: 28, style: .continuous)
                        .strokeBorder(isUnlocked ? Color.green.opacity(0.55) : Color.clear, lineWidth: 2)
                }
        }
        .animation(.spring(duration: 0.5, bounce: 0.3), value: isUnlocked)
        .sensoryFeedback(trigger: isUnlocked) { wasUnlocked, unlocked in
            unlocked && !wasUnlocked ? .success : nil
        }
    }

    private var header: some View {
        HStack(spacing: 16) {
            Image(systemName: isUnlocked ? "lock.open.fill" : "lock.fill")
                .font(.system(size: 30, weight: .semibold))
                .foregroundStyle(tint)
                .contentTransition(.symbolEffect(.replace))
                .frame(width: 68, height: 68)
                .background(Circle().fill(tint.opacity(0.14)))
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 0) {
                Text("Entitlement \u{201C}\(entitlementID)\u{201D}")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.secondary)
                Text(isUnlocked ? "Unlocked" : "Locked")
                    .font(.system(size: 42, weight: .bold, design: .rounded))
                    .foregroundStyle(isUnlocked ? Color.green : Color.primary)
                    .contentTransition(.interpolate)
                    .accessibilityIdentifier("status.entitlement")
            }

            Spacer(minLength: 0)

            Button(action: onRefresh) {
                ZStack {
                    Image(systemName: "arrow.clockwise").opacity(isRefreshing ? 0 : 1)
                    if isRefreshing { ProgressView() }
                }
                .frame(width: 22, height: 22)
            }
            .buttonStyle(.bordered)
            .buttonBorderShape(.circle)
            .disabled(isRefreshing)
            .accessibilityLabel("Refresh entitlements")
            .accessibilityIdentifier("status.refresh")
        }
    }

    @ViewBuilder
    private var details: some View {
        if let entitlement, entitlement.isActive {
            VStack(alignment: .leading, spacing: 4) {
                Label(Self.productLine(for: entitlement), systemImage: "checkmark.seal.fill")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.green)
                Text(Self.sourceLine(for: entitlement))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("status.detail")
        } else {
            Text("Buy below on the web. This flips to Unlocked as soon as RevenueCat has the purchase.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("status.hint")
        }
    }

    private var identity: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text("App User ID")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.secondary)
                Text(appUserID)
                    .font(.system(.footnote, design: .monospaced))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .textSelection(.enabled)
                    .accessibilityIdentifier("status.appUserID")
            }

            HStack {
                Button {
                    UIPasteboard.general.string = appUserID
                    copied = true
                } label: {
                    Label(copied ? "Copied" : "Copy ID", systemImage: copied ? "checkmark" : "doc.on.doc")
                }
                .accessibilityIdentifier("status.copyUserID")

                Spacer()

                Button(role: .destructive, action: onReset) {
                    Label("Reset user", systemImage: "arrow.counterclockwise")
                }
                .accessibilityIdentifier("status.resetUser")
            }
            .buttonStyle(.bordered)
            .controlSize(.small)
            .task(id: copied) {
                guard copied else { return }
                try? await Task.sleep(for: .seconds(1.5))
                copied = false
            }
        }
    }

    private static func productLine(for entitlement: EntitlementInfo) -> String {
        guard let expiration = entitlement.expirationDate else {
            return "\(entitlement.productIdentifier) · lifetime access"
        }
        let verb = entitlement.willRenew ? "renews" : "expires"
        return "\(entitlement.productIdentifier) · \(verb) \(expiration.formatted(date: .abbreviated, time: .shortened))"
    }

    private static func sourceLine(for entitlement: EntitlementInfo) -> String {
        let store = switch entitlement.store {
        case .external: "Paid on the web with Dodo Payments"
        case .testStore: "Test Store purchase"
        case .rcBilling: "RevenueCat Billing purchase"
        case .promotional: "Granted in the RevenueCat dashboard"
        case .appStore, .macAppStore: "App Store purchase"
        default: "Purchased in another store"
        }
        return entitlement.isSandbox ? "\(store) · sandbox" : store
    }
}
