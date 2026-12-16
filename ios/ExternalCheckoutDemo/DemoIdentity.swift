import Foundation

/// The demo's own App User ID (`demo-<uuid>`), persisted in UserDefaults.
///
/// Because the app logs in to RevenueCat with this ID and appends it to the Web Purchase Link,
/// a web purchase is attributed straight to this customer: no Redemption Link is needed.
struct DemoIdentity {
    static let launchArgumentFreshUser = "-freshDemoUser"

    private static let defaultsKey = "demo.appUserID"
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    /// The stored ID, created on first launch. UI tests pass `-freshDemoUser` to always start locked.
    func currentID(arguments: [String] = ProcessInfo.processInfo.arguments) -> String {
        if !arguments.contains(Self.launchArgumentFreshUser),
           let stored = defaults.string(forKey: Self.defaultsKey), !stored.isEmpty {
            return stored
        }
        return reset()
    }

    /// Replaces the stored ID with a new `demo-<uuid>` and returns it.
    @discardableResult
    func reset() -> String {
        let id = "demo-\(UUID().uuidString.lowercased())"
        defaults.set(id, forKey: Self.defaultsKey)
        return id
    }
}
