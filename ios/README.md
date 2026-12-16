# iOS demo: RevenueCat External Checkouts with Dodo Payments

A small SwiftUI app that sells a `pro` entitlement through a RevenueCat Web Purchase Link backed by the
Dodo Payments External Checkout. It uses the RevenueCat iOS SDK with the **Test Store** key, so it runs
in the iOS Simulator without App Store Connect, and it never makes a StoreKit purchase.

- `StatusView`: the `pro` entitlement, Locked or Unlocked, plus the App User ID and a "Reset user" button.
- `PaywallView`: the current offering's packages, each with "Buy on the web".

## Flow

```mermaid
sequenceDiagram
    participant App as iOS app
    participant RC as RevenueCat
    participant WPL as Web Purchase Link (pay.rev.cat)
    participant Dodo as Dodo External Checkout
    App->>RC: logIn("demo-<uuid>"), offerings()
    App->>WPL: SFSafariViewController: link/<app user id>?package_id=$rc_monthly
    WPL->>Dodo: app_user_id, product_id, checkout_token, return_url
    Dodo->>Dodo: Dodo checkout, buyer pays (test mode)
    Dodo->>RC: External Purchases API (customer_id = app user id, rc_checkout_token)
    Dodo->>WPL: redirect to return_url
    WPL->>RC: verify the checkout token
    WPL-->>App: success page (Done) or redirect to rc-28cdc9c443://...
    App->>RC: customerInfo(fetchPolicy: .fetchCurrent)
    RC-->>App: "pro" active, so the app shows Unlocked
```

| Step | Where in the app |
| --- | --- |
| 1. The app creates `demo-<uuid>` on first launch, stores it in UserDefaults and calls `Purchases.shared.logIn`. Web purchases are attributed straight to this ID. | `DemoIdentity`, `DemoStore.bootstrap()` |
| 2. The paywall shows `offerings.current` (falls back to `RC_OFFERING_ID`). | `DemoStore.loadOffering()`, `PaywallView` |
| 3. "Buy on the web" opens the RevenueCat Web Purchase Link in `SFSafariViewController`. | `DemoStore.buyOnWeb(_:)`, `SafariView` |
| 4. The Web Purchase Link hands off to the Dodo External Checkout, the buyer pays on Dodo, and Dodo reports the purchase to RevenueCat. | RevenueCat and Dodo, outside the app |
| 5. Back in the app, the entitlement flips to Unlocked. | `customerInfoStream`, refresh on close / foreground, `onOpenURL` |

### Which checkout URL is opened

`WebCheckoutLink.resolve` picks the first of:

1. `package.webCheckoutUrl` from the SDK. RevenueCat fills it in when a Web Purchase Link is attached to
   the offering, already personalised for the logged-in App User ID.
2. `offering.webCheckoutUrl` plus `package_id=<package identifier>`, so checkout opens on that package.
3. `RC_WEB_PURCHASE_LINK_URL` + `/<url-encoded App User ID>` + `?package_id=<package identifier>`, the
   [Web Purchase Link URL format](https://www.revenuecat.com/docs/web/web-billing/web-purchase-links#distributing-web-purchase-links)
   for identified customers. `package_id` preselects the package and skips package selection.

### Getting back to the app

- **Done in the in-app browser:** the app refreshes `CustomerInfo` and polls for up to 30 seconds, because
  Dodo reports the purchase from its server and it can land just after the buyer returns.
- **Custom scheme redirect:** the app registers `rc-28cdc9c443`, the External app's custom scheme. If the
  Web Purchase Link's success action redirects to `rc-28cdc9c443://...`, `onOpenURL` closes the browser and
  refreshes. A [Redemption Link](https://www.revenuecat.com/docs/web/redemption-links)
  (`rc-28cdc9c443://redeem_web_purchase?redemption_token=...`) is redeemed with
  `Purchases.shared.redeemWebPurchase` and the result is shown in a banner.
- **Foreground:** the app refreshes `CustomerInfo` every time it becomes active, and listens to
  `Purchases.shared.customerInfoStream` for anything else the SDK learns.

## Setup

Requirements: Xcode 27.3 (any Xcode 16+ should work), an iOS 17+ simulator, network access.
The only dependency is [RevenueCat purchases-ios](https://github.com/RevenueCat/purchases-ios) 5.111.0
(the `RevenueCat` product only), through Swift Package Manager.

```sh
cd ios
cp Config/Demo.xcconfig.example Config/Demo.xcconfig   # git-ignored
# edit Config/Demo.xcconfig: set RC_API_KEY to the Test Store public key (test_...)
open ExternalCheckoutDemo.xcodeproj                    # then Run on an iPhone simulator
```

Command line:

```sh
cd ios
xcrun simctl list devices available                    # pick a device
xcodebuild -project ExternalCheckoutDemo.xcodeproj -scheme ExternalCheckoutDemo \
  -configuration Debug -destination 'platform=iOS Simulator,name=iPhone 17 Pro' \
  -derivedDataPath build build
xcrun simctl boot 'iPhone 17 Pro'; open -a Simulator
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/ExternalCheckoutDemo.app
xcrun simctl launch booted com.dodopayments.demo.ExternalCheckoutDemo

# UI smoke test: launches as a fresh user, expects both packages and "Locked"
xcodebuild -project ExternalCheckoutDemo.xcodeproj -scheme ExternalCheckoutDemo \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro' test
```

Use the Debug configuration. The SDK deliberately stops Release builds that use a Test Store key.

### Config keys

`Config/Base.xcconfig` (committed) holds the defaults and optionally includes `Config/Demo.xcconfig`
(git-ignored), so a fresh clone builds and the app says what is missing. The values reach the app
through `Info.plist`.

| Key | Required | Default | Meaning |
| --- | --- | --- | --- |
| `RC_API_KEY` | yes | | Public SDK key of the RevenueCat **Test Store** app (`test_...`). Never a secret `sk_...` key; the app refuses one. |
| `RC_WEB_PURCHASE_LINK_URL` | no | | Sandbox Web Purchase Link (RevenueCat > Funnels > Purchase Links > Share URL), without the App User ID. Only used when the SDK returns no `webCheckoutUrl`. xcconfig reads `//` as a comment, so write `https:/$()/pay.rev.cat/...`. |
| `RC_ENTITLEMENT_ID` | no | `pro` | Entitlement shown as Locked / Unlocked. |
| `RC_OFFERING_ID` | no | `default` | Offering used when the project has no current offering. |
| `RC_REDEMPTION_URL_SCHEME` | no | `rc-28cdc9c443` | Registered URL scheme for Redemption Links and the success redirect. |

### RevenueCat setup this expects

Project "RevenueCat - Dodo" (sandbox):

- Entitlement `pro`.
- Offering `default` (current) with packages `$rc_monthly` (`pro_monthly`) and `$rc_lifetime`
  (`pro_lifetime`). Each package needs the Test Store product (what the app lists) and the External app
  product (what the Web Purchase Link sells), both attached to `pro`.
- A Web Purchase Link on that offering with the Dodo External Billing Provider as its web config, and
  the Dodo External Checkout URL as its External checkout URL
  (`https://integrations.dodopayments.tech/revenuecat/checkout/{endpoint_token}` in dev).
- Optional: success action "Redirect to a custom success page" with `rc-28cdc9c443://checkout-complete`,
  which brings the buyer straight back into the app.

## Accessibility identifiers

Every control has one, for UI automation and recording:

| Identifier | Element |
| --- | --- |
| `status.entitlement` | "Locked" / "Unlocked" |
| `status.detail`, `status.hint` | Active product and source / hint while locked |
| `status.appUserID`, `status.copyUserID`, `status.resetUser`, `status.refresh` | App User ID and actions |
| `paywall`, `paywall.loading`, `paywall.error`, `paywall.retry` | Paywall states |
| `package.<id>`, `package.<id>.title`, `package.<id>.period`, `package.<id>.price`, `package.<id>.buy` | One package, e.g. `package.$rc_monthly.buy` |
| `notice` | Result banner (redemption, unlock, errors) |
| `config.error` | Missing `RC_API_KEY` screen |

Launch with `-freshDemoUser` to start as a new `demo-<uuid>` customer (the UI test does).
