import Foundation
import RevenueCat

/// Resolves the RevenueCat Web Purchase Link that starts checkout for one package.
///
/// The Web Purchase Link uses the External Billing Provider configured on the offering, so the
/// customer picks the package on RevenueCat and RevenueCat hands off to the Dodo External Checkout.
struct WebCheckoutLink: Identifiable, Equatable {
    enum Source: String {
        case package = "SDK package.webCheckoutUrl"
        case offering = "SDK offering.webCheckoutUrl"
        case configured = "RC_WEB_PURCHASE_LINK_URL"
    }

    let id = UUID()
    let url: URL
    let source: Source
    let packageIdentifier: String

    /// 1. `package.webCheckoutUrl`: already personalised for the logged-in App User ID.
    /// 2. `offering.webCheckoutUrl` with `package_id`, so checkout opens on this package.
    /// 3. The configured link + `/<url-encoded App User ID>` + `?package_id=<package identifier>`.
    static func resolve(
        package: Package,
        offering: Offering,
        appUserID: String,
        configuredLink: URL?
    ) -> WebCheckoutLink? {
        if let url = package.webCheckoutUrl {
            return WebCheckoutLink(url: url, source: .package, packageIdentifier: package.identifier)
        }
        if let url = offering.webCheckoutUrl,
           let withPackage = url.addingQueryItem(name: packageIDParameter, value: package.identifier) {
            return WebCheckoutLink(url: withPackage, source: .offering, packageIdentifier: package.identifier)
        }
        if let base = configuredLink,
           let url = base.appending(component: appUserID)
               .addingQueryItem(name: packageIDParameter, value: package.identifier) {
            return WebCheckoutLink(url: url, source: .configured, packageIdentifier: package.identifier)
        }
        return nil
    }

    /// Web Purchase Link parameter that preselects a package and skips package selection.
    static let packageIDParameter = "package_id"

    static func == (lhs: Self, rhs: Self) -> Bool { lhs.id == rhs.id }
}

extension URL {
    /// Adds `name=value` unless the query already has `name`. The value is fully percent-encoded,
    /// so `$rc_monthly` becomes `%24rc_monthly`.
    func addingQueryItem(name: String, value: String) -> URL? {
        guard var components = URLComponents(url: self, resolvingAgainstBaseURL: false) else { return nil }
        var items = components.percentEncodedQueryItems ?? []
        guard !items.contains(where: { $0.name == name }) else { return self }

        let unreserved = CharacterSet(charactersIn:
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        guard let encoded = value.addingPercentEncoding(withAllowedCharacters: unreserved) else { return nil }
        items.append(URLQueryItem(name: name, value: encoded))
        components.percentEncodedQueryItems = items
        return components.url
    }
}
