import Foundation

/// Values injected from `Config/*.xcconfig` through Info.plist.
struct AppConfig: Equatable {
    /// Public RevenueCat SDK key. For this demo it is the Test Store key (`test_...`).
    let apiKey: String
    let entitlementID: String
    let offeringID: String
    let redemptionURLScheme: String
    /// Sandbox Web Purchase Link without the App User ID. Only a fallback: the SDK's
    /// `webCheckoutUrl` wins when the offering has a Web Purchase Link attached.
    let webPurchaseLinkURL: URL?

    enum LoadError: Error, Equatable {
        case missingAPIKey
        case secretAPIKey

        var message: String {
            switch self {
            case .missingAPIKey:
                "RC_API_KEY is empty. Copy ios/Config/Demo.xcconfig.example to ios/Config/Demo.xcconfig, "
                    + "set the Test Store public key, and rebuild."
            case .secretAPIKey:
                "RC_API_KEY is a secret key (sk_...). Use the public Test Store SDK key (test_...) instead."
            }
        }
    }

    static func load(from bundle: Bundle = .main) -> Result<AppConfig, LoadError> {
        let apiKey = bundle.string(forInfoKey: "RCAPIKey")
        guard !apiKey.isEmpty else { return .failure(.missingAPIKey) }
        guard !apiKey.hasPrefix("sk_") else { return .failure(.secretAPIKey) }

        let linkString = bundle.string(forInfoKey: "RCWebPurchaseLinkURL")
        let link = URL(string: linkString).flatMap { $0.scheme == "https" ? $0 : nil }

        return .success(AppConfig(
            apiKey: apiKey,
            entitlementID: bundle.string(forInfoKey: "RCEntitlementID", default: "pro"),
            offeringID: bundle.string(forInfoKey: "RCOfferingID", default: "default"),
            redemptionURLScheme: bundle.string(forInfoKey: "RCRedemptionURLScheme"),
            webPurchaseLinkURL: link
        ))
    }
}

private extension Bundle {
    func string(forInfoKey key: String, default fallback: String = "") -> String {
        let value = (object(forInfoDictionaryKey: key) as? String)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return value.isEmpty ? fallback : value
    }
}
