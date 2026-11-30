/** Pending (unsaved) entry model: dates, text<->paise conversion (string-based, no float money), validation, payloads. */
import type { Field, Pending, PaymentPayload, WorkPayload } from "../types.ts";

export const MAX_AMOUNT_PAISE = 100_000_000; // keep in sync with backend (₹10,00,000)
export const MAX_HOURS = 24;

export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MON[m - 1]} ${y}`;
}

export function newRequestId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return "req-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}

/** "700" / "700.5" / "₹1,200.50" -> integer paise, or null if not a clean amount (max 2 decimals). */
export function rupeesTextToPaise(text: string): number | null {
  const t = text.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [r, f = ""] = t.split(".");
  const v = Number(r) * 100 + Number(f.padEnd(2, "0"));
  return Number.isSafeInteger(v) ? v : null;
}
export function paiseToText(p: number | null): string {
  if (p === null) return "";
  const r = Math.floor(p / 100), rem = p % 100;
  return rem ? `${r}.${String(rem).padStart(2, "0")}` : String(r);
}
export function hoursTextToNumber(text: string): number | null {
  const t = text.trim();
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null;
}
export function hoursToText(h: number | null): string { return h === null ? "" : String(h); }

function group(n: number): string {
  const s = String(n);
  if (s.length <= 3) return s;
  let head = s.slice(0, -3), out = s.slice(-3);
  while (head.length > 2) { out = head.slice(-2) + "," + out; head = head.slice(0, -2); }
  return (head ? head + "," : "") + out;
}
/** Display only (same format as the backend): 70000 -> "₹700". Not used for any arithmetic. */
export function formatRupees(paise: number): string {
  const r = Math.floor(paise / 100), rem = paise % 100;
  return `₹${group(r)}${rem ? "." + String(rem).padStart(2, "0") : ""}`;
}

export type ErrorCode = "date" | "hours-missing" | "hours-range" | "amount-missing" | "amount-range";
export function validatePending(p: Pending, today: string): Partial<Record<"date" | "hours" | "amount", ErrorCode>> {
  const e: Partial<Record<"date" | "hours" | "amount", ErrorCode>> = {};
  if (!p.dateConfirmed || p.date > today || p.date < "2020-01-01") e.date = "date";
  if (p.kind === "work_entry") {
    if (p.hours === null) e.hours = "hours-missing";
    else if (!(p.hours > 0 && p.hours <= MAX_HOURS)) e.hours = "hours-range";
  }
  const needsAmount = p.kind === "payment_entry" || !p.wageUnknown;
  if (needsAmount) {
    if (p.amountPaise === null) e.amount = "amount-missing";
    else if (!(p.amountPaise > 0 && p.amountPaise <= MAX_AMOUNT_PAISE)) e.amount = "amount-range";
  }
  return e;
}
/** Which field to ask about next (one targeted question at a time), or null when complete. */
export function nextMissing(p: Pending, today: string): Field | null {
  const e = validatePending(p, today);
  if (e.date) return "date";
  if (e.hours) return "hours";
  if (e.amount) return p.kind === "work_entry" ? "wage" : "amount";
  return null;
}

export function buildWorkPayload(p: Pending, workerId: number): WorkPayload {
  return {
    worker_id: workerId, work_date: p.date, hours_worked: p.hours as number,
    agreed_wage_paise: p.wageUnknown ? null : (p.amountPaise as number),   // null only if the worker said it is unknown
    raw_transcript: p.transcript.slice(0, 1000), client_request_id: p.requestId, confirmed: true,
  };
}
export function buildPaymentPayload(p: Pending, workerId: number): PaymentPayload {
  return {
    worker_id: workerId, payment_date: p.date, amount_paise: p.amountPaise as number,
    raw_transcript: p.transcript.slice(0, 1000), client_request_id: p.requestId, confirmed: true,
  };
}
