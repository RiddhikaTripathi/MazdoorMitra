/** Deterministic Hindi/Hinglish/English intent + field extraction. No network, no LLM. */
import * as L from "./lexicon.ts";
import { findNumberRuns, type NumRun } from "./numbers.ts";
import { addDays, MAX_AMOUNT_PAISE } from "./pending.ts";

export type Intent = "work_entry" | "payment_entry" | "balance_query" | "workdays_query" | "history_query" | "unknown";
export interface Fields {
  hours: number | null; amountPaise: number | null;
  hoursUnclear: boolean; amountUnclear: boolean; untagged: NumRun[]; multiDay: boolean;
}
export interface ParseResult extends Fields {
  intent: Intent; reason?: "mixed" | "none";
  date: string; dateUnclear: boolean; wageUnknown: boolean; runs: number;
}
const KNOWN = new Set([...L.HOURS, ...L.CURRENCY, ...L.PAISE, ...L.DAYS, ...L.WORK, ...L.DONE, ...L.WAGE, ...L.AGREED,
  ...L.PAY_VERB, ...L.BALANCE, ...L.QUESTION, ...L.NO, ...L.TODAY, ...L.YESTERDAY]);

export function extractFields(tokens: string[]): Fields {
  const hours = new Set<number>(), amounts = new Set<number>();
  const f: Fields = { hours: null, amountPaise: null, hoursUnclear: false, amountUnclear: false, untagged: [], multiDay: false };
  for (const r of findNumberRuns(tokens)) {
    const next = tokens[r.end + 1], prev = tokens[r.start - 1];
    const bad = r.unsupported || r.badDecimals;
    if (next && L.HOURS.has(next)) { if (bad) f.hoursUnclear = true; else hours.add(r.valueH); }
    else if ((next && L.CURRENCY.has(next)) || (prev && L.CURRENCY.has(prev))) { if (bad) f.amountUnclear = true; else amounts.add(r.valueH); }
    else if (next && L.PAISE.has(next)) f.amountUnclear = true;          // "500 paise" is ambiguous: never guess
    else if (next && L.DAYS.has(next)) { if (r.valueH > 100) f.multiDay = true; }
    else if (bad || (r.endsWithScale && next !== undefined && !KNOWN.has(next))) { f.untagged.push({ ...r, unsupported: true }); }
    else f.untagged.push(r);
  }
  if (hours.size > 1) f.hoursUnclear = true; else if (hours.size === 1) f.hours = [...hours][0] / 100;
  if (amounts.size > 1) f.amountUnclear = true;
  else if (amounts.size === 1) {
    const v = [...amounts][0];
    if (v > MAX_AMOUNT_PAISE) f.amountUnclear = true; else f.amountPaise = v;
  }
  return f;
}

const has = (tokens: string[], s: Set<string>) => tokens.some((t) => s.has(t));

export function parseUtterance(text: string, today: string): ParseResult {
  const tokens = L.tokenize(text);
  const f = extractFields(tokens);
  const runs = findNumberRuns(tokens).length;
  const moneyWords = has(tokens, L.WAGE) || has(tokens, L.AGREED) || has(tokens, L.PAY_VERB) || has(tokens, L.MONEY);
  if (f.amountPaise === null && !f.amountUnclear && moneyWords) {
    if (f.untagged.length === 1 && !f.untagged[0].unsupported) {
      const v = f.untagged[0].valueH;
      if (v > MAX_AMOUNT_PAISE) f.amountUnclear = true; else f.amountPaise = v;
    } else if (f.untagged.length >= 1) f.amountUnclear = true;
  }

  let date = today, dateUnclear = false;
  if (has(tokens, L.MONTHS)) dateUnclear = true;
  else if (has(tokens, L.YESTERDAY)) date = addDays(today, -1);
  else if (has(tokens, L.DAY_BEFORE)) date = addDays(today, -2);
  if ((has(tokens, L.YESTERDAY) || has(tokens, L.DAY_BEFORE)) && has(tokens, L.FUTURE)) { dateUnclear = true; date = today; }

  const base = { ...f, date, dateUnclear, wageUnknown: false, runs };
  const question = has(tokens, L.QUESTION);
  if (runs === 0) {
    if (question && has(tokens, L.DAYS)) return { ...base, intent: "workdays_query" };
    if (has(tokens, L.BALANCE) || (question && (has(tokens, L.MONEY) || has(tokens, L.WAGE) || has(tokens, L.PAY_VERB))))
      return { ...base, intent: "balance_query" };
    if (has(tokens, L.HISTORY)) return { ...base, intent: "history_query" };
    if (question) return { ...base, intent: "unknown", reason: "none" };
  }
  const hoursSignal = f.hours !== null || f.hoursUnclear;
  const workSignal = hoursSignal || (has(tokens, L.WORK) && (has(tokens, L.DONE) || runs > 0));
  const paySignal = has(tokens, L.PAY_VERB) && (runs > 0 || has(tokens, L.MONEY) || has(tokens, L.WAGE));
  if (has(tokens, L.NO) && has(tokens, L.DONE) && !hoursSignal) return { ...base, intent: "unknown", reason: "none" };
  if (workSignal && paySignal) return { ...base, intent: "unknown", reason: "mixed" };
  if (paySignal) return { ...base, intent: "payment_entry" };
  if (workSignal) {
    const wageUnknown = f.amountPaise === null && !f.amountUnclear && has(tokens, L.NO) && has(tokens, L.UNKNOWN_WAGE_HINT);
    return { ...base, intent: "work_entry", wageUnknown };
  }
  return { ...base, intent: "unknown", reason: "none" };
}

export type Answer =
  | { ok: true; hours?: number; amountPaise?: number; wageUnknown?: true; date?: string }
  | { ok: false; reason: "none" | "ambiguous" };

/** Parse the reply to ONE targeted question (or a correction when field === "any"). */
export function parseAnswer(text: string, field: "date" | "hours" | "wage" | "amount" | "any", kind: "work_entry" | "payment_entry", today: string): Answer {
  const tokens = L.tokenize(text);
  if (field === "date") {
    if (has(tokens, L.MONTHS) || has(tokens, L.FUTURE)) return { ok: false, reason: "ambiguous" };
    if (has(tokens, L.TODAY)) return { ok: true, date: today };
    if (has(tokens, L.YESTERDAY)) return { ok: true, date: addDays(today, -1) };
    if (has(tokens, L.DAY_BEFORE)) return { ok: true, date: addDays(today, -2) };
    return { ok: false, reason: "none" };
  }
  if (field === "wage" && has(tokens, L.NO) && has(tokens, L.UNKNOWN_WAGE_HINT) && findNumberRuns(tokens).length === 0)
    return { ok: true, wageUnknown: true };
  const f = extractFields(tokens);
  if (f.hoursUnclear || f.amountUnclear) return { ok: false, reason: "ambiguous" };
  const out: { hours?: number; amountPaise?: number } = {};
  if (f.hours !== null) out.hours = f.hours;
  if (f.amountPaise !== null) out.amountPaise = f.amountPaise;
  if (f.untagged.length > 1 || f.untagged.some((u) => u.unsupported)) return { ok: false, reason: "ambiguous" };
  if (f.untagged.length === 1) {
    const v = f.untagged[0].valueH;
    const target = field === "hours" ? "hours" : field === "wage" || field === "amount" ? "amount"
      : kind === "payment_entry" || has(tokens, L.AMOUNT_TARGET) ? "amount" : has(tokens, L.HOURS_TARGET) ? "hours" : null;
    if (target === null || (target === "hours" ? out.hours !== undefined : out.amountPaise !== undefined)) return { ok: false, reason: "ambiguous" };
    if (target === "hours") out.hours = v / 100; else out.amountPaise = v;
  }
  if (field === "hours" && out.hours === undefined) return { ok: false, reason: "none" };
  if ((field === "wage" || field === "amount") && out.amountPaise === undefined) return { ok: false, reason: "none" };
  if (out.hours === undefined && out.amountPaise === undefined) return { ok: false, reason: "none" };
  return { ok: true, ...out };
}
