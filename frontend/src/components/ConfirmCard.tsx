import { useEffect, useState } from "react";
import type { Msgs } from "../logic/i18n.ts";
import { addDays, formatDate, hoursTextToNumber, hoursToText, paiseToText, rupeesTextToPaise, validatePending } from "../logic/pending.ts";
import type { Pending } from "../types.ts";

interface Props {
  p: Pending; t: Msgs; today: string; saving: boolean;
  onEdit: (f: "date" | "hours" | "amount", v: string) => void; onWageUnknown: (v: boolean) => void;
  onConfirm: () => void; onChange: () => void; onCancel: () => void;
}

export function ConfirmCard({ p, t, today, saving, onEdit, onWageUnknown, onConfirm, onChange, onCancel }: Props) {
  const ui = t.ui, isWork = p.kind === "work_entry";
  const [hText, setH] = useState(hoursToText(p.hours));
  const [aText, setA] = useState(paiseToText(p.amountPaise));
  useEffect(() => { if (hoursTextToNumber(hText) !== p.hours) setH(hoursToText(p.hours)); }, [p.hours]);   // voice corrections update the box
  useEffect(() => { if (rupeesTextToPaise(aText) !== p.amountPaise) setA(paiseToText(p.amountPaise)); }, [p.amountPaise]);
  const errors = validatePending(p, today);
  const blocked = Object.keys(errors).length > 0 || saving;
  const hl = (f: string) => (p.asking === f || (p.asking === "wage" && f === "amount") || p.asking === "any" ? " asking" : "");
  const err = (c?: Parameters<Msgs["fieldError"]>[0]) => (c ? <p className="field-error" role="alert">{t.fieldError(c)}</p> : null);

  return (
    <section className="card confirm" aria-labelledby="confirm-title">
      <div className="row">
        <span className={`badge ${isWork ? "badge-work" : "badge-pay"}`}>{isWork ? ui.work : ui.payment}</span>
        <span className="pending-note">{ui.pendingNote}</span>
      </div>
      <h2 id="confirm-title">{ui.confirmTitle}</h2>
      <p className="raw" lang="hi">“{p.transcript}”</p>

      <div className={`field${hl("date")}`}>
        <label htmlFor="f-date">{ui.date}</label>
        <input id="f-date" type="date" value={p.date} min="2020-01-01" max={today} onChange={(e) => onEdit("date", e.target.value)} />
        <div className="quick">
          <button type="button" onClick={() => onEdit("date", today)}>{ui.today}</button>
          <button type="button" onClick={() => onEdit("date", addDays(today, -1))}>{ui.yesterday}</button>
          <span className="date-read">{formatDate(p.date)}</span>
        </div>
        {err(errors.date)}
      </div>

      {isWork && (
        <div className={`field${hl("hours")}`}>
          <label htmlFor="f-hours">{ui.hours}</label>
          <input id="f-hours" inputMode="decimal" autoComplete="off" value={hText}
            onChange={(e) => { setH(e.target.value); onEdit("hours", e.target.value); }} />
          {err(errors.hours)}
        </div>
      )}

      <div className={`field${hl("amount")}`}>
        <label htmlFor="f-amount">{isWork ? ui.amountWork : ui.amountPay}</label>
        <input id="f-amount" inputMode="decimal" autoComplete="off" value={aText} disabled={isWork && p.wageUnknown}
          onChange={(e) => { setA(e.target.value); onEdit("amount", e.target.value); }} />
        {isWork && (
          <label className="check">
            <input type="checkbox" checked={p.wageUnknown} onChange={(e) => onWageUnknown(e.target.checked)} /> {ui.wageUnknown}
          </label>
        )}
        {err(errors.amount)}
      </div>

      <div className="actions">
        <button type="button" className="btn primary" disabled={blocked} onClick={onConfirm}>{ui.confirm}</button>
        <button type="button" className="btn" onClick={onChange}>{ui.change}</button>
        <button type="button" className="btn danger" onClick={onCancel}>{ui.cancel}</button>
      </div>
    </section>
  );
}
