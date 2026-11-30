import type { Msgs } from "../logic/i18n.ts";
import type { Summary } from "../types.ts";

/** Every number shown here comes straight from GET /api/summary; the UI does no money arithmetic. */
export function Dashboard({ s, t }: { s: Summary | null; t: Msgs }) {
  const ui = t.ui;
  if (!s) return <section className="dash" aria-busy="true"><p>{ui.loading}</p></section>;
  return (
    <section className="dash" aria-label="Dashboard">
      <div className="card stat"><span className="stat-label">{ui.cardWorkdays}</span><strong>{s.workdays}</strong></div>
      <div className="card stat"><span className="stat-label">{ui.cardAgreed}</span><strong>{s.display.total_agreed}</strong></div>
      <div className="card stat"><span className="stat-label">{ui.cardPaid}</span><strong>{s.display.total_paid}</strong></div>
      <div className="card stat stat-main"><span className="stat-label">{ui.cardOutstanding}</span>
        <strong>{s.display.outstanding}</strong>
        {s.overpaid_paise > 0 && <small>{ui.overpaid}: {s.display.overpaid}</small>}
        {s.incomplete_wage_count > 0 && <small>{s.incomplete_wage_count} {ui.incompleteNote}</small>}
      </div>
    </section>
  );
}
