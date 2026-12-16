# RevenueCat External Checkout demo (Dodo Payments)

A small static web app that sells through [RevenueCat External Checkouts](https://www.revenuecat.com/docs/web/web-billing/overview) with a **Dodo Payments** hosted checkout. It uses only the RevenueCat Web SDK (`@revenuecat/purchases-js` 1.83.0) and the Dodo Checkout URL. There is no server, and no code of its own on the payment path, so it exercises exactly what a merchant would build.

The web app lives in [`web/`](web/).

## Setup

1. **Dodo:** in a test-mode business, install the RevenueCat app from the Dodo dashboard and add a product map line (RevenueCat product ID → Dodo product).
2. **RevenueCat:** create an **External** app in your project and copy its **public** API key (`ext_…`). Never use the secret key (`sk_…`); the demo refuses it.
3. **Dodo:** copy the **Checkout URL** shown in the RevenueCat app settings.
4. Set the env vars and run:

```bash
cd web
cp .env.example .env   # fill in the values below
npm install
npm run dev            # http://localhost:5173
```

| Variable | Value |
|---|---|
| `VITE_RC_EXTERNAL_API_KEY` | Public API key of the RevenueCat External app |
| `VITE_DODO_CHECKOUT_URL` | Checkout URL from the Dodo dashboard |
| `VITE_RC_ENTITLEMENT_ID` | Entitlement shown as Locked/Unlocked (default `pro`) |

All three are public and end up in the bundle. A missing or invalid value shows a setup screen that names it. In test mode, `http://localhost` return URLs are accepted, so local development works end to end.

## How the flow works

```mermaid
sequenceDiagram
    autonumber
    actor Buyer
    participant Demo as Demo (Web SDK)
    participant RC as RevenueCat
    participant Endpoint as Dodo Checkout URL
    participant Checkout as Dodo hosted checkout

    Buyer->>Demo: Click "Buy" on a package
    Demo->>RC: purchase({ rcPackage })
    RC-->>Demo: checkout_token
    Demo->>Endpoint: Redirect with app_user_id, product_id, checkout_token, return_url
    Endpoint->>Checkout: 302 to a checkout session
    Buyer->>Checkout: Pay (or cancel)
    Checkout-->>RC: Purchase reported (webhook, with rc_checkout_token)
    Checkout->>Demo: 302 to /return?checkout_token=…&checkout_outcome=success|failed|cancelled
    alt checkout_outcome = cancelled
        Demo-->>Buyer: "Checkout cancelled" (no RevenueCat call)
    else success / failed
        Demo->>RC: resumeExternalPurchase({ checkoutToken, waitTimeoutMs: 15000 })
        RC-->>Demo: completed | pending | failed | expired
        Demo-->>Buyer: Outcome + active entitlements
    end
```

- The app user ID is kept in `localStorage` (anonymous by default, via `Purchases.generateRevenueCatAnonymousAppUserId()`), because `resumeExternalPurchase` must run with the same ID that started checkout. "Use my own user ID" and "Reset" cover identified users.
- `/return` reads only `checkout_token` and `checkout_outcome`. Other parameters are never rendered.
- **`checkout_outcome` is never trusted on its own.** Only `resumeExternalPurchase` returning `completed` unlocks anything. `pending` is retried every 5 s for up to 2 minutes, then a "Check again" button is shown. A reported `failed` shows "Payment failed" and is still checked once with RevenueCat.
- If the buyer closes the tab after paying, the purchase still reaches RevenueCat. Reopening the paywall with the same user shows the entitlement as unlocked.

### No-code alternative

The same Checkout URL also works in a RevenueCat **Web Purchase Link** or **Funnel**: set it as the external checkout URL in the RevenueCat dashboard. No code is needed.

## Test cards (test mode)

| Card | Result |
|---|---|
| `4242 4242 4242 4242` | Succeeds |
| `4000 0000 0000 0002` | Declined |

Any future expiry and any CVC.

## Redemption links and `send_customer_email`

RevenueCat sends a Redemption Link by email to buyers who purchase with an anonymous app user ID. This needs the Dodo RevenueCat app setting `send_customer_email` **on** (the default). Turning it off stops those emails.

## Scripts (in `web/`)

| Script | What |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck and build to `dist/` |
| `npm run preview` | Serve the build |
| `npm test` | Vitest unit tests (return-page state machine, config) |
| `npm run e2e` | Playwright against a deployed demo: `DEMO_URL=https://… npm run e2e` (skipped without `DEMO_URL`) |

CI runs build and unit tests on every PR. The **E2E (deployed demo)** workflow runs Playwright on demand with a `demo_url` input.

## Deploy

Cloudflare Pages serves `web/dist`. `web/public/_redirects` rewrites `/return` to the app (`/return / 200`), keeping the query string. Unknown paths already fall back to `index.html` on Pages.

```bash
cd web
npm run build
npx wrangler pages deploy dist --project-name revenuecat-external-checkout-demo
```
