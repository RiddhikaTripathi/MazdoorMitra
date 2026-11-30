import test from "node:test";
import assert from "node:assert/strict";
import { FlowController } from "../src/logic/flow.ts";
import { ApiError, NetworkError } from "../src/logic/errors.ts";
import type { Alt, Api, MicError, RecCallbacks, Recognizer, Speaker } from "../src/logic/ports.ts";
import type { HistoryItem, PaymentPayload, SaveResponse, Summary, WorkPayload } from "../src/types.ts";
import { todayIST } from "../src/logic/pending.ts";

// ---------- test doubles (the fake API computes sums ONLY to stand in for the real backend) ----------
class FakeApi implements Api {
  works: WorkPayload[] = []; pays: PaymentPayload[] = []; saveCalls = 0; summaryCalls = 0;
  delay = 0; failNext: Error | null = null;
  async worker() { return { id: 1, display_name: "Ramesh (demo)", preferred_language: "hi-IN", created_at: "" }; }
  private s(): Summary {
    const a = this.works.reduce((x, w) => x + (w.agreed_wage_paise ?? 0), 0), p = this.pays.reduce((x, y) => x + y.amount_paise, 0);
    const o = Math.max(a - p, 0), none = !this.works.length && !this.pays.length;
    const r = (n: number) => `₹${n / 100}`;
    return { worker_id: 1, currency: "INR", label: "Recorded outstanding balance", disclaimer: "",
      total_agreed_paise: a, total_paid_paise: p, outstanding_paise: o, overpaid_paise: Math.max(p - a, 0),
      balance_status: none ? "no_records" : o > 0 ? "outstanding" : p > a ? "overpaid" : "settled",
      workdays: new Set(this.works.map((w) => w.work_date)).size, work_record_count: this.works.length, payment_count: this.pays.length,
      incomplete_wage_count: this.works.filter((w) => w.agreed_wage_paise === null).length,
      display: { total_agreed: r(a), total_paid: r(p), outstanding: r(o), overpaid: r(Math.max(p - a, 0)) },
      spoken_hi: none ? "Abhi aapka koi kaam ya payment record nahi hai. Pehle apna kaam record karein."
        : `Aapki recorded mazdoori ${r(a)} hai. ${r(p)} mile hain. ${r(o)} baaki hain.` };
  }
  async summary() { this.summaryCalls++; return this.s(); }
  async history(): Promise<HistoryItem[]> {
    return [...this.works.map((w) => ({ type: "work" as const, id: 1, date: w.work_date, hours_worked: w.hours_worked, amount_paise: w.agreed_wage_paise, amount_display: w.agreed_wage_paise === null ? null : `₹${w.agreed_wage_paise / 100}`, description: "", raw_transcript: w.raw_transcript, created_at: "" })),
      ...this.pays.map((y) => ({ type: "payment" as const, id: 1, date: y.payment_date, hours_worked: null, amount_paise: y.amount_paise, amount_display: `₹${y.amount_paise / 100}`, description: "", raw_transcript: y.raw_transcript, created_at: "" }))];
  }
  private async gate() {
    this.saveCalls++;
    if (this.delay) await new Promise((r) => setTimeout(r, this.delay));
    if (this.failNext) { const e = this.failNext; this.failNext = null; throw e; }
  }
  async saveWork(p: WorkPayload): Promise<SaveResponse> {
    await this.gate();
    const dup = this.works.some((w) => w.client_request_id === p.client_request_id);
    if (!dup) this.works.push(p);
    return { saved: true, duplicate: dup, record: {}, summary: this.s() };
  }
  async savePayment(p: PaymentPayload): Promise<SaveResponse> {
    await this.gate();
    const dup = this.pays.some((w) => w.client_request_id === p.client_request_id);
    if (!dup) this.pays.push(p);
    return { saved: true, duplicate: dup, record: {}, summary: this.s() };
  }
}
class FakeRec implements Recognizer {
  cb: RecCallbacks | null = null; starts = 0;
  start(_l: string, cb: RecCallbacks) { this.cb = cb; this.starts++; }
  stop() { this.cb?.onEnd(); }
  abort() { this.cb = null; }
  async hear(...texts: string[]) { const c = this.cb!; assert.ok(c, "recognizer is not listening"); this.cb = null; c.onFinal(texts.map((t): Alt => ({ transcript: t, confidence: 0.9 }))); await flush(); }
  async hearConf(text: string, confidence: number) { const c = this.cb!; this.cb = null; c.onFinal([{ transcript: text, confidence }]); await flush(); }
  async fail(e: MicError) { const c = this.cb!; this.cb = null; c.onError(e); await flush(); }
  get listening() { return this.cb !== null; }
}
class FakeSpeaker implements Speaker {
  said: string[] = []; ok = true;
  async speak(t: string, _l?: string[]) { this.said.push(t); return { ok: this.ok }; }
  cancel() {}
  get last() { return this.said[this.said.length - 1]; }
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
async function rig(opts: { stt?: boolean; tts?: boolean; lang?: "hi" | "hinglish" } = {}) {
  const api = new FakeApi(), rec = new FakeRec(), spk = new FakeSpeaker();
  let n = 0;
  const ctl = new FlowController({ api, recognizer: opts.stt === false ? null : rec, speaker: opts.tts === false ? null : spk, newId: () => `req-test-${++n}-aaaa` }, opts.lang ?? "hinglish");
  await ctl.init();
  return { api, rec, spk, ctl };
}
const WORK = "Aaj 8 ghante kaam kiya, 700 rupaye mazdoori tay hui.";
const PAY = "Thekedar ne 500 rupaye diye.";

test("B/C/D: work entry -> pending, NOT saved until 'haan', then saved exactly once", async () => {
  const { api, rec, spk, ctl } = await rig();
  ctl.micTap(); assert.equal(ctl.state.phase, "listening");
  await rec.hear(WORK);
  const p = ctl.state.pending!;
  assert.deepEqual([p.kind, p.hours, p.amountPaise, p.date, p.wageUnknown], ["work_entry", 8, 70000, todayIST(), false]);
  assert.equal(ctl.state.phase, "listening");                                           // card stays up while it listens for haan/nahi
  assert.equal(spk.last, "Aaj 8 ghante kaam aur 700 rupaye mazdoori record karun?");   // read-back, ₹ spoken as "rupaye"
  assert.equal(api.saveCalls, 0); assert.equal(api.works.length, 0);                    // C: nothing saved yet
  assert.ok(rec.listening, "hands-free: listens for the answer after the read-back");
  await rec.hear("haan");
  assert.equal(api.works.length, 1);                                                    // D
  assert.deepEqual({ ...api.works[0], client_request_id: "x" }, {
    worker_id: 1, work_date: todayIST(), hours_worked: 8, agreed_wage_paise: 70000,     // integer paise, never rupees
    raw_transcript: WORK, client_request_id: "x", confirmed: true });
  assert.match(api.works[0].client_request_id, /^req-test-/);
  assert.equal(ctl.state.pending, null); assert.equal(ctl.state.phase, "success");
});

test("E/F: payment, then balance question -> spoken + displayed ₹200", async () => {
  const { api, rec, spk, ctl } = await rig();
  ctl.micTap(); await rec.hear(WORK); await rec.hear("haan");
  ctl.micTap(); await rec.hear(PAY);
  assert.equal(ctl.state.pending!.kind, "payment_entry");
  assert.equal(spk.last, "Aaj 500 rupaye payment mila. Ise record karun?");
  assert.equal(api.pays.length, 0);
  await rec.hear("haan");
  assert.equal(api.pays.length, 1); assert.equal(api.pays[0].amount_paise, 50000); assert.equal(api.pays[0].confirmed, true);
  assert.notEqual(api.pays[0].client_request_id, api.works[0].client_request_id);   // unique per transaction
  const before = api.summaryCalls;
  ctl.micTap(); await rec.hear("Mere kitne paise baaki hain?");
  assert.ok(api.summaryCalls > before, "balance comes from the summary API");
  assert.equal(ctl.state.answer, "Aapki recorded mazdoori ₹700 hai. ₹500 mile hain. ₹200 baaki hain.");
  assert.equal(spk.last, "Aapki recorded mazdoori 700 rupaye hai. 500 rupaye mile hain. 200 rupaye baaki hain.");
  assert.equal(ctl.state.summary!.outstanding_paise, 20000);
});

test("Hindi (Devanagari) read-back and balance answer", async () => {
  const { api, rec, spk, ctl } = await rig({ lang: "hi" });
  ctl.micTap(); await rec.hear("आज 8 घंटे काम किया 700 रुपये मजदूरी तय हुई");
  assert.equal(spk.last, "आज 8 घंटे काम और 700 रुपये मजदूरी रिकॉर्ड करूँ?");
  await rec.hear("हाँ"); assert.equal(api.works.length, 1);
  ctl.micTap(); await rec.hear("ठेकेदार ने 500 रुपये दिए"); await rec.hear("हाँ");
  ctl.micTap(); await rec.hear("मेरे कितने पैसे बाकी हैं");
  assert.match(ctl.state.answer!, /₹700 है। ₹500 मिले हैं। ₹200 बाकी हैं।/);
});

test("G: 'nahi' and 'cancel' save nothing", async () => {
  for (const word of ["nahi", "cancel", "नहीं"]) {
    const { api, rec, ctl } = await rig();
    ctl.micTap(); await rec.hear(WORK); await rec.hear(word);
    assert.equal(api.saveCalls, 0, word); assert.equal(ctl.state.pending, null); assert.equal(ctl.state.phase, "idle");
    assert.match(ctl.state.message!.text, /Kuch save nahi hua/);
  }
});

test("H: correct a misheard amount before saving (badlo, and 'nahi 800')", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.hear("Aaj 8 ghante kaam kiya, 800 rupaye mazdoori tay hui");   // misheard 800
  const id1 = ctl.state.pending!.requestId;
  await rec.hear("badlo");
  assert.equal(ctl.state.pending!.asking, "any");
  await rec.hear("700 rupaye");
  assert.equal(ctl.state.pending!.amountPaise, 70000); assert.notEqual(ctl.state.pending!.requestId, id1);
  assert.match(ctl.state.pending!.transcript, /800 rupaye.*\| 700 rupaye/);              // both utterances kept for traceability
  assert.equal(api.saveCalls, 0);                                                         // still needs a fresh 'haan'
  await rec.hear("nahi 650 rupaye");
  assert.equal(ctl.state.pending!.amountPaise, 65000); assert.equal(api.saveCalls, 0);
  await rec.hear("haan");
  assert.equal(api.works.length, 1); assert.equal(api.works[0].agreed_wage_paise, 65000);
});

test("manual edits in the card change the pending entry and still need Confirm", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.hear(WORK);
  ctl.editField("amount", "1,250.50"); ctl.editField("hours", "9.5");
  assert.deepEqual([ctl.state.pending!.amountPaise, ctl.state.pending!.hours], [125050, 9.5]);
  assert.equal(api.saveCalls, 0);
  ctl.editField("hours", "abc");                                    // invalid -> null -> cannot be saved
  await ctl.confirm(); assert.equal(api.saveCalls, 0);
  ctl.editField("hours", "9.5"); await ctl.confirm();
  assert.deepEqual([api.works[0].hours_worked, api.works[0].agreed_wage_paise], [9.5, 125050]);
});

test("missing wage: asks, never invents; 'pata nahi' saves null", async () => {
  const { api, rec, spk, ctl } = await rig();
  ctl.micTap(); await rec.hear("Aaj 8 ghante kaam kiya");
  assert.equal(ctl.state.pending!.amountPaise, null); assert.equal(ctl.state.pending!.asking, "wage");
  assert.match(spk.last, /^Mazdoori kitni tay hui/); assert.equal(api.saveCalls, 0);
  await rec.hear("pata nahi");
  assert.equal(ctl.state.pending!.wageUnknown, true);
  assert.equal(spk.last, "Aaj 8 ghante kaam record karun? Mazdoori ka amount darj nahi hoga.");
  await rec.hear("haan");
  assert.equal(api.works[0].agreed_wage_paise, null); assert.equal(api.works[0].hours_worked, 8);
});

test("missing hours / amount are asked one at a time; repeated failure falls back to manual fields", async () => {
  const { api, rec, spk, ctl } = await rig();
  ctl.micTap(); await rec.hear("Thekedar ne paise diye");
  assert.equal(ctl.state.pending!.asking, "amount"); assert.equal(spk.last, "Kitne rupaye mile?");
  await rec.hear("pata nahi"); await rec.hear("kuch nahi"); await rec.hear("blah");
  assert.equal(spk.last, "Neeche box mein khud likh dijiye, phir 'Sahi hai' dabayein.");
  assert.equal(api.saveCalls, 0);
  ctl.editField("amount", "500"); await ctl.confirm();
  assert.equal(api.pays[0].amount_paise, 50000);
});

test("noise: low confidence and disagreeing alternatives are NOT guessed", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.hearConf(WORK, 0.2);
  assert.equal(ctl.state.pending, null); assert.match(ctl.state.message!.text, /dobara bolein/);
  ctl.micTap(); await rec.hear("Aaj 8 ghante kaam kiya 700 rupaye mazdoori", "Aaj 8 ghante kaam kiya 800 rupaye mazdoori");
  assert.equal(ctl.state.pending, null); assert.match(ctl.state.message!.text, /saaf nahi sunai diye/);
  assert.equal(api.saveCalls, 0);
});
test("a confirmation is never guessed: 'haan' vs 'nahi' alternatives, or unrelated words", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.hear(WORK);
  await rec.hear("haan", "nahi"); assert.equal(api.saveCalls, 0);
  await rec.hear("pata nahi kya"); assert.equal(api.saveCalls, 0);     // 'nahi' => discard, not save
  assert.equal(api.saveCalls, 0);
});
test("unrelated words in confirm mode re-ask, then fall back to the buttons", async () => {
  const { api, rec, spk, ctl } = await rig();
  ctl.micTap(); await rec.hear(WORK);
  await rec.hear("hmm kuch"); assert.equal(spk.last, "Haan ya nahi bolein. Badalne ke liye 'badlo' bolein.");
  await rec.hear("hmm kuch"); await rec.hear("hmm kuch");
  assert.match(spk.last, /Neeche box/); assert.ok(ctl.state.pending); assert.equal(api.saveCalls, 0);
});

test("double 'haan' / double tap saves once; server duplicate is reported", async () => {
  const { api, rec, ctl } = await rig(); api.delay = 20;
  ctl.micTap(); await rec.hear(WORK);
  await Promise.all([ctl.confirm(), ctl.confirm(), ctl.confirm()]);
  assert.equal(api.saveCalls, 1); assert.equal(api.works.length, 1);
});

test("save failures keep the entry, say nothing was confirmed, and retry with the SAME request id", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.hear(PAY); const id = ctl.state.pending!.requestId;
  api.failNext = new NetworkError("offline"); await ctl.confirm();
  assert.equal(ctl.state.phase, "confirming"); assert.ok(ctl.state.pending); assert.equal(ctl.state.message!.tone, "error");
  assert.match(ctl.state.message!.text, /pushti nahi hui/);
  api.failNext = new ApiError("amount_paise: Amount must be greater than zero.", 422); await ctl.confirm();
  assert.match(ctl.state.message!.text, /^Save nahi hua: amount_paise/); assert.ok(ctl.state.pending);
  await ctl.confirm();
  assert.equal(api.pays.length, 1); assert.equal(api.pays[0].client_request_id, id); assert.equal(ctl.state.phase, "success");
});
test("server says duplicate -> user told it was already recorded", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.hear(PAY);
  api.pays.push({ worker_id: 1, payment_date: todayIST(), amount_paise: 50000, raw_transcript: "x", confirmed: true, client_request_id: ctl.state.pending!.requestId });
  await ctl.confirm();
  assert.match(ctl.state.message!.text, /pehle se record hai/); assert.equal(api.pays.length, 1);
});

test("text fallback: speech unsupported -> typed input drives the same flow", async () => {
  const { api, ctl } = await rig({ stt: false });
  assert.equal(ctl.state.sttSupported, false);
  ctl.micTap(); assert.equal(ctl.state.micIssue, "unsupported"); assert.match(ctl.state.message!.text, /Chrome ya Edge/);
  await ctl.submitText(WORK); assert.ok(ctl.state.pending); assert.equal(api.saveCalls, 0);
  await ctl.submitText("haan"); assert.equal(api.works.length, 1);
  await ctl.submitText(PAY); await ctl.submitText("haan");
  await ctl.submitText("mere kitne paise baaki hain");
  assert.match(ctl.state.answer!, /₹200 baaki hain/);
});
test("mic permission denied -> instructions + text fallback keeps working", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.fail("denied");
  assert.equal(ctl.state.micIssue, "denied"); assert.equal(ctl.state.phase, "error"); assert.match(ctl.state.message!.text, /Allow/);
  await ctl.submitText(PAY); assert.ok(ctl.state.pending); await ctl.submitText("haan"); assert.equal(api.pays.length, 1);
});
test("speech service/network error, no-speech: explicit message, nothing saved", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.fail("network"); assert.match(ctl.state.message!.text, /Kuch save nahi hua/);
  ctl.micTap(); await rec.fail("no-speech"); assert.match(ctl.state.message!.text, /Kuch sunai nahi diya/);
  ctl.micTap(); ctl.micTap(); await flush();   // tap again = stop; recognizer ends with no result
  assert.equal(api.saveCalls, 0);
});
test("TTS unavailable or failing: text answer still shown, flow continues, replay is possible", async () => {
  const none = await rig({ tts: false });
  none.ctl.micTap(); await none.rec.hear(WORK);
  assert.equal(none.ctl.state.ttsFailed, true); assert.match(none.ctl.state.message!.text, /record karun\?$/);
  await none.rec.hear("haan"); assert.equal(none.api.works.length, 1);
  const bad = await rig(); bad.spk.ok = false;
  bad.ctl.micTap(); await bad.rec.hear(PAY); assert.equal(bad.ctl.state.ttsFailed, true);
  bad.spk.ok = true; bad.ctl.replay(); await flush(); assert.equal(bad.ctl.state.ttsFailed, false);
});

test("unsupported phrases get the help message; mixed/multi-day phrases are not saved", async () => {
  const { api, rec, spk, ctl } = await rig();
  ctl.micTap(); await rec.hear("aaj mausam kaisa hai");
  assert.match(spk.last, /Main ye kar sakta hoon/); assert.equal(ctl.state.pending, null);
  ctl.micTap(); await rec.hear("8 ghante kaam kiya 700 mile"); assert.match(spk.last, /mazdoori tay hui hai ya payment/);
  ctl.micTap(); await rec.hear("teen din kaam kiya 2100 rupaye"); assert.match(spk.last, /ek hi din/);
  assert.equal(api.saveCalls, 0); assert.equal(ctl.state.pending, null);
});
test("empty state + workdays + history queries use the API", async () => {
  const { rec, ctl } = await rig();
  ctl.micTap(); await rec.hear("mere kitne paise baaki hain");
  assert.match(ctl.state.answer!, /koi kaam ya payment record nahi hai/);
  ctl.micTap(); await rec.hear(WORK); await rec.hear("haan");
  ctl.micTap(); await rec.hear("kitne din kaam kiya"); assert.equal(ctl.state.answer, "Ab tak 1 din ka kaam record hai.");
  ctl.micTap(); await rec.hear("mera hisaab dikhao"); assert.match(ctl.state.answer!, /Aakhri 1 entries neeche hain\. .*8 ghante kaam, ₹700/);
});
test("a pending entry is never saved by switching language or by listening again", async () => {
  const { api, rec, ctl } = await rig();
  ctl.micTap(); await rec.hear(WORK); ctl.setLang("hi"); ctl.micTap(); await flush();
  assert.equal(api.saveCalls, 0); assert.ok(ctl.state.pending);
  await ctl.cancel(); assert.equal(api.saveCalls, 0); assert.equal(ctl.state.pending, null);
});
