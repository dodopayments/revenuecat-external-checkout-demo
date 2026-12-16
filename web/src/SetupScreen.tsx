import type { ConfigProblem } from "./config";

export function SetupScreen({ problems }: { readonly problems: readonly ConfigProblem[] }) {
  return (
    <section className="card" data-testid="setup-screen">
      <h1>Setup needed</h1>
      <p>Set these values in <code>web/.env</code> (see <code>.env.example</code>), then restart <code>npm run dev</code>.</p>
      <ul className="problems">
        {problems.map((p) => (
          <li key={p.name}>
            <code>{p.name}</code>: {p.reason}
          </li>
        ))}
      </ul>
    </section>
  );
}
