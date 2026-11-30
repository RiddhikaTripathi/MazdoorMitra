/** Voice-flow controller (framework-free, dependency-injected so it is testable without a browser).
 *  SAFETY INVARIANT: api.saveWork / api.savePayment are called from exactly one place, confirm(),
 *  which runs only after an explicit Haan/yes (voice, typed) or a tap on the Confirm button. */
import type { Field, HistoryItem, LangId, MicIssue, Pending, Phase, Summary, Worker } from "../types.ts";
import { decideAll } from "./commands.ts";
import { ApiError } from "./errors.ts";
import { forSpeech, T, type Msgs } from "./i18n.ts";
import { parseAnswer, parseUtterance, type Answer, type ParseResult } from "./parser.ts";
import {
  buildPaymentPayload, buildWorkPayload, formatRupees, hoursTextToNumber, newRequestId, nextMissing,
  rupeesTextToPaise, todayIST, validatePending,
} from "./pending.ts";
import type { Alt, Api, MicError, Recognizer, Speaker } from "./ports.ts";

const CONF_MIN = 0.5;   // below this recognition confidence we ask the user to repeat
const MAX_ASKS = 3;     // targeted questions per field before falling back to manual entry
const MAX_YESNO = 2;

export interface FlowDeps { api: Api; recognizer: Recognizer | null; speaker: Speaker | null; now?: () => Date; newId?: () => string }
export interface FlowMessage { text: string; tone: "info" | "success" | "error" }
export interface FlowState {
  lang: LangId; phase: Phase; heard: string; interim: string; pending: Pending | null;
  message: FlowMessage | null; answer: string | null; lastSpoken: string; ttsFailed: boolean; speaking: boolean;
  worker: Worker | null; summary: Summary | null; history: HistoryItem[]; loading: boolean; loadError: string | null;
  sttSupported: boolean; ttsSupported: boolean; micIssue: MicIssue | null;
}
type Mode = "command" | "confirm" | "clarify";

export class FlowController {
  state: FlowState;
  private listeners = new Set<() => void>();
  private token = 0;
  private saving = false;
  private yesNoTries = 0;
  private deps: FlowDeps;
  private started = false;

  constructor(deps: FlowDeps, lang: LangId = "hinglish") {
    this.deps = deps;
    this.state = {
      lang, phase: "idle", heard: "", interim: "", pending: null, message: null, answer: null, lastSpoken: "",
      ttsFailed: false, speaking: false, worker: null, summary: null, history: [], loading: true, loadError: null,
      sttSupported: deps.recognizer !== null, ttsSupported: deps.speaker !== null, micIssue: null,
    };
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.state;
  private set(patch: Partial<FlowState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach((l) => l()); }
  private get m(): Msgs { return T[this.state.lang]; }
  private today() { return todayIST(this.deps.now?.()); }
  private id() { return (this.deps.newId ?? newRequestId)(); }
  private rest(): Phase { return this.state.pending ? "confirming" : "idle"; }
  private mode(): Mode { const p = this.state.pending; return p ? (p.asking ? "clarify" : "confirm") : "command"; }

  // ---------- loading ----------
  async init() {
    if (this.started) return;   // safe under React StrictMode's double effect
    this.started = true;
    try {
      const worker = await this.deps.api.worker();
      this.set({ worker });
      await this.refresh();
    } catch { this.set({ loadError: this.m.loadFailed }); }
    this.set({ loading: false, message: { text: this.m.greeting, tone: "info" }, lastSpoken: this.m.greeting });
  }
  async refresh() {
    const w = this.state.worker; if (!w) return;
    const [summary, history] = await Promise.all([this.deps.api.summary(w.id), this.deps.api.history(w.id, 20)]);
    this.set({ summary, history, loadError: null });
  }
  setLang(lang: LangId) { this.set({ lang }); }

  // ---------- speech out ----------
  private async say(text: string, tone: FlowMessage["tone"] = "info") {
    const lang = this.state.lang;
    this.set({ message: { text, tone }, lastSpoken: text, ttsFailed: false, speaking: this.deps.speaker !== null });
    if (!this.deps.speaker) { this.set({ speaking: false, ttsFailed: true }); return; }
    const r = await this.deps.speaker.speak(forSpeech(text, lang), this.m.speechLang).catch(() => ({ ok: false }));
    this.set({ speaking: false, ttsFailed: !r.ok });
  }
  /** Speak a question, then (hands-free) listen for the answer. A newer user action cancels the stale continuation. */
  private async prompt(text: string, mode: Mode) {
    const tok = this.token;
    await this.say(text);
    if (tok !== this.token || !this.deps.recognizer || this.state.micIssue) return;
    this.listen(mode);
  }
  replay() { if (this.state.lastSpoken) void this.say(this.state.lastSpoken, this.state.message?.tone ?? "info"); }

  // ---------- speech in ----------
  private interrupt() {
    this.token++;
    this.deps.recognizer?.abort(); this.deps.speaker?.cancel();
    this.set({ interim: "", speaking: false });
  }
  micTap() {
    const s = this.state;
    if (s.phase === "saving" || s.phase === "processing") return;
    if (s.phase === "listening") { this.deps.recognizer?.stop(); return; }
    if (!this.deps.recognizer) { this.set({ micIssue: "unsupported", phase: this.rest(), message: { text: this.m.errUnsupported, tone: "error" } }); return; }
    this.deps.speaker?.cancel();
    this.set({ micIssue: null, answer: s.phase === "success" ? null : s.answer });
    this.listen(this.mode());
  }
  private listen(mode: Mode) {
    const rec = this.deps.recognizer; if (!rec) return;
    const tok = ++this.token;
    this.set({ phase: "listening", interim: "", micIssue: null });
    try {
      rec.start("hi-IN", {
        onInterim: (t) => { if (tok === this.token) this.set({ interim: t }); },
        onFinal: (alts) => { if (tok === this.token) void this.onSpeech(alts, mode); },
        onError: (e) => { if (tok === this.token) void this.onMicError(e); },
        onEnd: () => { if (tok === this.token && this.state.phase === "listening") void this.onMicError("no-speech"); },
      });
    } catch { void this.onMicError("unknown"); }
  }
  private async onMicError(e: MicError) {
    const m = this.m;
    if (e === "aborted") { this.set({ phase: this.rest() }); return; }
    if (e === "no-speech") { this.set({ phase: this.rest() }); await this.say(m.noSpeech); return; }
    const issue: MicIssue = e === "denied" ? "denied" : e === "no-mic" ? "no-mic" : "network";
    const text = e === "denied" ? m.errDenied : e === "no-mic" ? m.errNoMic : m.errNetworkStt;
    this.set({ micIssue: issue, phase: this.state.pending ? "confirming" : "error" });
    await this.say(text, "error");
  }
  private async onSpeech(alts: Alt[], mode: Mode) {
    const clean = alts.filter((a) => a.transcript.trim());
    if (!clean.length) { await this.onMicError("no-speech"); return; }
    const top = clean[0];
    this.set({ phase: "processing", heard: top.transcript, interim: "" });
    if (top.confidence > 0 && top.confidence < CONF_MIN) {
      this.set({ phase: this.rest() });
      await this.prompt(this.m.repeat, mode === "command" ? "command" : mode);
      return;
    }
    await this.process(clean.map((a) => a.transcript), mode);
  }

  /** Text fallback / typed input goes through exactly the same path as speech. */
  async submitText(text: string) {
    const t = text.trim(); if (!t || this.state.phase === "saving") return;
    this.interrupt();
    this.set({ heard: t, phase: "processing", answer: null });
    await this.process([t], this.mode());
  }
  private async process(texts: string[], mode: Mode) {
    if (mode === "command") return this.onCommand(texts);
    if (mode === "confirm") return this.onConfirmation(texts);
    return this.onClarify(texts);
  }

  // ---------- commands ----------
  private async onCommand(texts: string[]) {
    const m = this.m, today = this.today();
    const parsed = texts.map((t) => parseUtterance(t, today));
    const top = parsed[0];
    this.set({ answer: null });
    switch (top.intent) {
      case "work_entry": case "payment_entry": {
        if (top.multiDay) { this.set({ phase: "idle" }); await this.say(m.multiDay); return; }
        if (this.disagree(parsed)) { this.set({ phase: "idle" }); await this.say(m.unclearNumbers); return; }
        const pending: Pending = {
          kind: top.intent, requestId: this.id(), date: top.date, dateConfirmed: !top.dateUnclear,
          hours: top.intent === "work_entry" ? top.hours : null, amountPaise: top.amountPaise,
          wageUnknown: top.wageUnknown, transcript: texts[0], asking: null, tries: {},
        };
        this.yesNoTries = 0;
        this.set({ pending, phase: "confirming" });
        await this.advance();
        return;
      }
      case "balance_query": return this.query(async (s) => m.balance(s));
      case "workdays_query": return this.query(async (s) => m.workdays(s.workdays));
      case "history_query": return this.queryHistory();
      default:
        this.set({ phase: "idle" });
        await this.say(top.reason === "mixed" ? m.mixed : m.help);
    }
  }
  /** Alternatives that parse to the same intent but different numbers = noisy audio: never guess. */
  private disagree(p: ParseResult[]): boolean {
    const [top, ...rest] = p;
    return rest.some((o) => o.intent === top.intent &&
      ((o.amountPaise !== null && top.amountPaise !== null && o.amountPaise !== top.amountPaise) ||
       (o.hours !== null && top.hours !== null && o.hours !== top.hours)));
  }
  private async query(compose: (s: Summary) => Promise<string>) {
    const w = this.state.worker;
    try {
      if (!w) throw new Error("no worker");
      const summary = await this.deps.api.summary(w.id);   // server-side numbers only; the UI never calculates a balance
      const history = await this.deps.api.history(w.id, 20);
      const text = await compose(summary);
      this.set({ summary, history, answer: text, phase: "success" });
      await this.say(text, "success");
    } catch {
      this.set({ phase: "error" });
      await this.say(this.m.loadFailed, "error");
    }
  }
  private async queryHistory() {
    const w = this.state.worker;
    try {
      if (!w) throw new Error("no worker");
      const [summary, history] = await Promise.all([this.deps.api.summary(w.id), this.deps.api.history(w.id, 20)]);
      const text = this.m.history(history);
      this.set({ summary, history, answer: text, phase: "success" });
      await this.say(text, "success");
    } catch { this.set({ phase: "error" }); await this.say(this.m.loadFailed, "error"); }
  }

  // ---------- confirmation loop ----------
  private async advance() {
    const m = this.m, p = this.state.pending; if (!p) return;
    const field = nextMissing(p, this.today());
    if (field) {
      const asked = p.tries[field] ?? 0;
      this.set({ pending: { ...p, asking: field, tries: { ...p.tries, [field]: asked + 1 } }, phase: "confirming" });
      if (asked >= MAX_ASKS) { await this.say(m.manual); return; }
      await this.prompt(asked === 0 ? m.ask(field) : m.notUnderstood(field), "clarify");
      return;
    }
    this.set({ pending: { ...p, asking: null }, phase: "confirming" });
    await this.prompt(this.readback(p), "confirm");
  }
  private readback(p: Pending): string {
    const m = this.m, dw = m.dateWord(p.date, this.today());
    if (p.kind === "payment_entry") return m.readPay(dw, formatRupees(p.amountPaise as number));
    const h = String(p.hours);
    return p.wageUnknown ? m.readWorkNoWage(dw, h) : m.readWork(dw, h, formatRupees(p.amountPaise as number));
  }
  private async onConfirmation(texts: string[]) {
    const d = decideAll(texts);
    if (d === "yes") { this.yesNoTries = 0; return this.confirm(); }
    if (d === "cancel") return this.discard();
    if (d === "no" || d === "change") {
      const c = this.tryCorrection(texts);
      if (c === "applied") return this.advance();
      if (d === "no" && c === "none") return this.discard();
      this.set({ pending: { ...this.state.pending!, asking: "any" }, phase: "confirming" });
      await this.prompt(c === "ambiguous" ? this.m.askHoursOrAmount : this.m.askChange, "clarify");
      return;
    }
    this.set({ phase: "confirming" });
    if (++this.yesNoTries > MAX_YESNO) { await this.say(this.m.manual); return; }
    await this.prompt(this.m.yesNo, "confirm");
  }
  private answers(texts: string[], field: Field): Answer {
    const p = this.state.pending!, today = this.today();
    const all = texts.map((t) => parseAnswer(t, field, p.kind, today));
    const ok = all.filter((a): a is Extract<Answer, { ok: true }> => a.ok);
    if (!ok.length) return all[0];
    if (new Set(ok.map((a) => JSON.stringify(a))).size > 1) return { ok: false, reason: "ambiguous" }; // alternatives disagree
    return ok[0];
  }
  private tryCorrection(texts: string[]): "applied" | "ambiguous" | "none" {
    const a = this.answers(texts, "any");
    if (!a.ok) return a.reason === "ambiguous" ? "ambiguous" : "none";
    this.apply(a, texts[0]);
    return "applied";
  }
  private apply(a: Extract<Answer, { ok: true }>, utterance: string) {
    const p = this.state.pending!;
    this.set({ pending: {
      ...p, requestId: this.id(), asking: null,
      hours: a.hours ?? p.hours, amountPaise: a.amountPaise ?? p.amountPaise,
      wageUnknown: a.wageUnknown ? true : a.amountPaise !== undefined ? false : p.wageUnknown,
      date: a.date ?? p.date, dateConfirmed: a.date ? true : p.dateConfirmed,
      transcript: (p.transcript + " | " + utterance).slice(0, 1000),
    } });
  }
  private async onClarify(texts: string[]) {
    const p = this.state.pending; if (!p) return;
    if (decideAll(texts) === "cancel") return this.discard();
    const field: Field = p.asking ?? "any";
    const a = this.answers(texts, field);
    if (a.ok) { this.apply(a, texts[0]); return this.advance(); }
    if (field === "any") {
      this.set({ phase: "confirming" });
      await this.prompt(a.reason === "ambiguous" ? this.m.askHoursOrAmount : this.m.askChange, "clarify");
      return;
    }
    await this.advance();   // asks again (up to MAX_ASKS), then falls back to manual fields
  }

  // ---------- buttons (same paths as voice) ----------
  async change() {
    const p = this.state.pending; if (!p) return;
    this.interrupt();
    this.set({ pending: { ...p, asking: "any" }, phase: "confirming" });
    await this.prompt(this.m.askChange, "clarify");
  }
  async cancel() { this.interrupt(); await this.discard(); }
  private async discard() {
    this.set({ pending: null, phase: "idle", heard: "", interim: "" });
    await this.say(this.m.discarded);
  }
  /** Manual edits from the card. Any content change gets a fresh request id (a new, distinct entry). */
  editField(field: "date" | "hours" | "amount", text: string) {
    const p = this.state.pending; if (!p || this.saving) return;
    this.interrupt();
    const next: Pending = { ...p, requestId: this.id(), asking: null };
    if (field === "date") { next.date = text; next.dateConfirmed = text !== ""; }
    if (field === "hours") next.hours = hoursTextToNumber(text);
    if (field === "amount") { next.amountPaise = rupeesTextToPaise(text); if (next.amountPaise !== null) next.wageUnknown = false; }
    this.set({ pending: next, phase: "confirming" });
  }
  setWageUnknown(v: boolean) {
    const p = this.state.pending; if (!p || p.kind !== "work_entry" || this.saving) return;
    this.interrupt();
    this.set({ pending: { ...p, wageUnknown: v, requestId: this.id(), asking: null }, phase: "confirming" });
  }

  /** THE ONLY SAVE PATH. */
  async confirm() {
    const p = this.state.pending, w = this.state.worker, m = this.m;
    if (!p || !w || this.saving) return;                       // double "haan" / double tap is ignored
    if (Object.keys(validatePending(p, this.today())).length) { await this.advance(); return; }
    this.saving = true; this.interrupt();
    this.set({ phase: "saving" });
    try {
      const res = p.kind === "work_entry"
        ? await this.deps.api.saveWork(buildWorkPayload(p, w.id))
        : await this.deps.api.savePayment(buildPaymentPayload(p, w.id));
      if (!res.saved) throw new ApiError("Server did not confirm the save.", 500);
      const history = await this.deps.api.history(w.id, 20).catch(() => this.state.history);
      this.set({ pending: null, phase: "success", summary: res.summary, history, answer: null, heard: "" });
      await this.say(res.duplicate ? m.duplicate : p.kind === "work_entry" ? m.savedWork : m.savedPay, "success");
    } catch (e) {
      this.set({ phase: "confirming" });
      await this.say(e instanceof ApiError ? m.saveFailed(e.message) : m.saveNetwork, "error");   // pending kept; same request id on retry
    } finally { this.saving = false; }
  }
}
