import { config } from "./config";
import { Paywall } from "./Paywall";
import { ReturnPage } from "./ReturnPage";
import { SetupScreen } from "./SetupScreen";

export function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  let page;
  if (!config.ok) {
    page = <SetupScreen problems={config.problems} />;
  } else if (path === "/return") {
    page = <ReturnPage config={config.config} search={window.location.search} />;
  } else {
    page = <Paywall config={config.config} />;
  }

  return (
    <div className="shell">
      <header className="header">
        <a href="/" className="brand">
          RevenueCat × Dodo Payments
        </a>
        <span className="tag">External Checkout demo</span>
      </header>
      <main>{page}</main>
    </div>
  );
}
