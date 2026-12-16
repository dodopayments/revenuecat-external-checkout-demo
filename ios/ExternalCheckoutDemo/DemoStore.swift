import Foundation
import Observation
import RevenueCat

/// Owns the RevenueCat session: identity, offering, `pro` entitlement and web checkout.
@Observable
final class DemoStore {
    struct Notice: Identifiable, Equatable {
        enum Kind { case info, success, failure }

        let id = UUID()
        let kind: Kind
        let message: String
    }

    let config: AppConfig

    private(set) var appUserID: String
    private(set) var offering: Offering?
    private(set) var offeringError: String?
    private(set) var isLoadingOffering = false
    private(set) var proEntitlement: EntitlementInfo?
    private(set) var isRefreshing = false
    var notice: Notice?
    /// Presented in `SFSafariViewController` while non-nil.
    var checkout: WebCheckoutLink?

    var isPro: Bool { proEntitlement?.isActive == true }

    private let identity: DemoIdentity
    private var hasCustomerInfo = false
    private var bootstrapTask: Task<Void, Never>?
    private var customerInfoTask: Task<Void, Never>?
    private var pollTask: Task<Void, Never>?

    init(config: AppConfig, identity: DemoIdentity = DemoIdentity()) {
        self.config = config
        self.identity = identity
        self.appUserID = identity.currentID()

        #if DEBUG
        Purchases.logLevel = .debug
        #endif
        Purchases.configure(withAPIKey: config.apiKey, appUserID: appUserID)
    }

    // MARK: - Lifecycle

    /// Logs in with the demo App User ID, loads the offering and starts listening for
    /// `CustomerInfo` updates. Safe to call more than once.
    func start() async {
        if bootstrapTask == nil {
            bootstrapTask = Task { await bootstrap() }
        }
        await bootstrapTask?.value
    }

    private func bootstrap() async {
        listenForCustomerInfo()
        let loginSucceeded = await logIn(appUserID)
        if !loginSucceeded {
            bootstrapTask = nil
        }
        await loadOffering()
    }

    /// `customerInfoStream` emits the cached value first, then every change RevenueCat reports,
    /// so the entitlement flips to Unlocked as soon as the SDK sees the web purchase.
    private func listenForCustomerInfo() {
        customerInfoTask?.cancel()
        customerInfoTask = Task { [weak self] in
            for await info in Purchases.shared.customerInfoStream {
                guard let self, !Task.isCancelled else { return }
                self.apply(info)
            }
        }
    }

    private func logIn(_ id: String) async -> Bool {
        do {
            let (info, _) = try await Purchases.shared.logIn(id)
            appUserID = id
            apply(info)
            return true
        } catch {
            show(.failure, "Couldn't log in to RevenueCat: \(error.localizedDescription)")
            return false
        }
    }

    /// Loads the current offering (falling back to `RC_OFFERING_ID`).
    func loadOffering() async {
        isLoadingOffering = true
        offeringError = nil
        defer { isLoadingOffering = false }

        do {
            let offerings = try await Purchases.shared.offerings()
            offering = offerings.current ?? offerings.offering(identifier: config.offeringID)
            if offering == nil {
                offeringError = "No current offering. Make \"\(config.offeringID)\" current in RevenueCat."
            } else if offering?.availablePackages.isEmpty == true {
                offeringError = "The offering has no packages for the Test Store app."
            }
        } catch {
            offering = nil
            offeringError = error.localizedDescription
        }
    }

    // MARK: - Customer info

    /// Fetches fresh `CustomerInfo` from RevenueCat (skipping the SDK cache).
    func refreshCustomerInfo() async {
        await start()
        isRefreshing = true
        defer { isRefreshing = false }

        do {
            apply(try await Purchases.shared.customerInfo(fetchPolicy: .fetchCurrent))
        } catch {
            show(.failure, "Couldn't refresh entitlements: \(error.localizedDescription)")
        }
    }

    func refreshAll() async {
        await refreshCustomerInfo()
        await loadOffering()
    }

    private func apply(_ info: CustomerInfo) {
        let wasPro = isPro
        let isFirstUpdate = !hasCustomerInfo
        hasCustomerInfo = true
        proEntitlement = info.entitlements.all[config.entitlementID]

        guard isPro, !wasPro else { return }
        pollTask?.cancel()
        // Only celebrate a change seen live, not the state restored at launch.
        if !isFirstUpdate {
            show(.success, "Pro unlocked. RevenueCat has the web purchase.")
        }
    }

    // MARK: - Identity

    /// Starts over as a brand-new customer, e.g. before recording the flow again.
    func resetUser() async {
        await start()
        pollTask?.cancel()
        checkout = nil
        let newID = identity.reset()
        proEntitlement = nil
        hasCustomerInfo = false
        offering = nil
        let loginSucceeded = await logIn(newID)
        if loginSucceeded {
            show(.info, "New customer: \(newID)")
        }
        await loadOffering()
    }

    // MARK: - Web checkout

    /// Opens the Web Purchase Link for `package` and the current App User ID.
    func buyOnWeb(_ package: Package) {
        guard let offering else { return }
        guard let link = WebCheckoutLink.resolve(
            package: package,
            offering: offering,
            appUserID: appUserID,
            configuredLink: config.webPurchaseLinkURL
        ) else {
            show(.failure, "No web checkout URL. Attach a Web Purchase Link to the offering "
                + "or set RC_WEB_PURCHASE_LINK_URL in Config/Demo.xcconfig.")
            return
        }
        checkout = link
    }

    /// Called when the in-app browser closes. The Dodo checkout reports the purchase to
    /// RevenueCat from its server, which can land a moment after the buyer returns, so poll briefly.
    func checkoutDidClose() {
        pollTask?.cancel()
        guard !isPro else { return }
        pollTask = Task { [weak self] in
            for _ in 0..<10 {
                guard let self, !Task.isCancelled else { return }
                await self.refreshCustomerInfo()
                if self.isPro { return }
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }

    // MARK: - Deep links

    /// Handles `rc-28cdc9c443://redeem_web_purchase?redemption_token=...` (Redemption Links)
    /// and any other return to the app through the custom scheme.
    func handleOpenURL(_ url: URL) async {
        guard url.scheme?.lowercased() == config.redemptionURLScheme.lowercased() else { return }
        await start()
        checkout = nil

        guard let redemption = url.asWebPurchaseRedemption else {
            show(.info, "Back from checkout. Checking RevenueCat...")
            checkoutDidClose()
            return
        }

        show(.info, "Redeeming web purchase...")
        switch await Purchases.shared.redeemWebPurchase(redemption) {
        case let .success(info):
            apply(info)
            show(.success, "Web purchase redeemed.")
        case let .error(error):
            show(.failure, "Redemption failed: \(error.localizedDescription)")
        case .invalidToken:
            show(.failure, "This redemption link is not valid.")
        case .purchaseBelongsToOtherUser:
            show(.failure, "This purchase belongs to another customer.")
        case let .expired(obfuscatedEmail):
            show(.failure, "This redemption link expired. A new one was sent to \(obfuscatedEmail).")
        }
    }

    // MARK: - Notices

    private func show(_ kind: Notice.Kind, _ message: String) {
        notice = Notice(kind: kind, message: message)
    }
}
