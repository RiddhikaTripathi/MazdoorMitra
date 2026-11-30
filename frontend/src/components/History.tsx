import type { Msgs } from "../logic/i18n.ts";
import { formatDate } from "../logic/pending.ts";
import type { HistoryItem } from "../types.ts";

export function History({ items, t }: { items: HistoryItem[]; t: Msgs }) {
  const ui = t.ui;
  return (
    <section aria-labelledby="hist-title" className="hist">
      <h2 id="hist-title">{ui.history}</h2>
      {items.length === 0 ? <p className="muted">{ui.noHistory}</p> : (
        <ul>
          {items.map((i) => (
            <li key={`${i.type}-${i.id}`} className="card item">
              <span className={`badge ${i.type === "work" ? "badge-work" : "badge-pay"}`}>{i.type === "work" ? ui.work : ui.payment}</span>
              <div className="item-main">
                <strong>{i.amount_display ?? "—"}</strong>
                <span>{formatDate(i.date)}{i.type === "work" && i.hours_worked !== null ? ` · ${i.hours_worked} ${ui.hours}` : ""}</span>
                <small lang="hi">“{i.raw_transcript}”</small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
