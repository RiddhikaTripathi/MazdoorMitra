import test from "node:test";
import assert from "node:assert/strict";
import { parseUtterance, parseAnswer } from "../src/logic/parser.ts";
import { decide, decideAll } from "../src/logic/commands.ts";
import { UNIT_CONFLICTS, findNumberRuns } from "../src/logic/numbers.ts";
import { tokenize } from "../src/logic/lexicon.ts";
import { rupeesTextToPaise, formatRupees, validatePending, todayIST, addDays } from "../src/logic/pending.ts";
import type { Pending } from "../src/types.ts";

const T = "2026-11-27";
const p = (s: string) => parseUtterance(s, T);
const val = (s: string) => findNumberRuns(tokenize(s)).map((r) => r.valueH);

test("number tables have no conflicting spellings", () => assert.deepEqual(UNIT_CONFLICTS, []));

test("number words: Hindi, Devanagari, English, halves (hundredths = paise)", () => {
  assert.deepEqual(val("saat sau rupaye"), [70000]);
  assert.deepEqual(val("सात सौ पचपन रुपये"), [75500]);
  assert.deepEqual(val("dedh sau"), [15000]);
  assert.deepEqual(val("dhai hazaar"), [250000]);
  assert.deepEqual(val("sadhe saat sau"), [75000]);
  assert.deepEqual(val("do hazaar paanch sau"), [250000]);
  assert.deepEqual(val("twenty five hundred"), [250000]);
  assert.deepEqual(val("₹1,200"), [120000]);
  assert.deepEqual(val("७०० रुपये"), [70000]);
  assert.deepEqual(val("700.50"), [70050]);
  assert.deepEqual(val("8 700"), [800, 70000]);          // two separate numbers, not 8700
  assert.deepEqual(val("kar do"), []);                    // "do" is only a number before a unit word
  assert.deepEqual(val("ke saath 8 ghante"), [800]);      // "saath" = with, not 60
});

test("B: spec phrase -> work_entry 8h ₹700 today", () => {
  const r = p("Aaj 8 ghante kaam kiya, 700 rupaye mazdoori tay hui.");
  assert.equal(r.intent, "work_entry");
  assert.equal(r.hours, 8); assert.equal(r.amountPaise, 70000); assert.equal(r.date, T); assert.equal(r.dateUnclear, false);
});
test("mixed Hindi-English, Devanagari, number words", () => {
  const a = p("Aaj 8 hours kaam kiya, 700 rupees milenge.");
  assert.deepEqual([a.intent, a.hours, a.amountPaise], ["work_entry", 8, 70000]);
  const b = p("आज 8 घंटे काम किया 700 रुपये मजदूरी तय हुई");
  assert.deepEqual([b.intent, b.hours, b.amountPaise], ["work_entry", 8, 70000]);
  const c = p("aaj aath ghante kaam kiya saat sau rupaye tay hue");
  assert.deepEqual([c.intent, c.hours, c.amountPaise], ["work_entry", 8, 70000]);
  const d = p("8 ghante kaam kiya 700 mazdoori tay hui");   // no 'rupaye': single untagged number + wage word
  assert.equal(d.amountPaise, 70000);
  const e = p("saade saat ghante kaam kiya 600 rupaye");
  assert.equal(e.hours, 7.5);
});
test("E: payment", () => {
  for (const s of ["Thekedar ne 500 rupaye diye.", "ठेकेदार ने 500 रुपये दिए", "thekedar ne paanch sau rupaye diye", "mujhe 500 rupaye mile"]) {
    const r = p(s); assert.deepEqual([r.intent, r.amountPaise], ["payment_entry", 50000], s);
  }
});
test("queries", () => {
  assert.equal(p("Mere kitne paise baaki hain?").intent, "balance_query");
  assert.equal(p("मेरे कितने पैसे बाकी हैं").intent, "balance_query");
  assert.equal(p("kitne din kaam kiya").intent, "workdays_query");
  assert.equal(p("mera hisaab dikhao").intent, "history_query");
});
test("dates: default today, kal = yesterday, unclear dates are flagged not guessed", () => {
  assert.equal(p("kal 8 ghante kaam kiya 700 rupaye").date, "2026-11-26");
  assert.equal(p("12 november ko 8 ghante kaam kiya").dateUnclear, true);
  assert.equal(p("kal 8 ghante kaam kiya 700 rupaye milenge").dateUnclear, true);
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.match(todayIST(), /^\d{4}-\d{2}-\d{2}$/);
});
test("never guess amounts", () => {
  assert.equal(p("sava sau rupaye diye").amountPaise, null);
  assert.equal(p("sava sau rupaye diye").amountUnclear, true);
  assert.equal(p("500 paise diye").amountUnclear, true);
  assert.equal(p("8 ghante kaam kiya 9 ghante 700 rupaye").hoursUnclear, true);
  assert.equal(p("700 rupaye 800 rupaye diye").amountUnclear, true);
  assert.equal(p("aaj 8 ghante kaam kiya 300 500 mazdoori").amountPaise, null);
  assert.equal(p("8 ghante kaam kiya").amountPaise, null);          // wage missing -> stays null
  assert.equal(p("8 ghante kaam kiya 700 mile").reason, "mixed");
  assert.equal(p("thekedar ne paise diye").amountPaise, null);
  assert.equal(p("teen din kaam kiya 2100 rupaye").multiDay, true);
  assert.equal(p("kitne paise diye").intent, "balance_query");       // a question, never a payment entry
  assert.equal(p("kya haal hai").intent, "unknown");
});
test("wage unknown is only set when the worker says so", () => {
  assert.equal(p("8 ghante kaam kiya mazdoori tay nahi hui").wageUnknown, true);
  assert.equal(p("8 ghante kaam kiya").wageUnknown, false);
});
test("parseAnswer: targeted answers and corrections", () => {
  assert.deepEqual(parseAnswer("8 ghante", "hours", "work_entry", T), { ok: true, hours: 8 });
  assert.deepEqual(parseAnswer("aath", "hours", "work_entry", T), { ok: true, hours: 8 });   // "aath" answers "kitne ghante?"
  assert.equal(parseAnswer("pata nahi", "hours", "work_entry", T).ok, false);                 // no number -> ask again
});
test("parseAnswer more", () => {
  assert.deepEqual(parseAnswer("700", "wage", "work_entry", T), { ok: true, amountPaise: 70000 });
  assert.deepEqual(parseAnswer("pata nahi", "wage", "work_entry", T), { ok: true, wageUnknown: true });
  assert.deepEqual(parseAnswer("800 rupaye", "any", "work_entry", T), { ok: true, amountPaise: 80000 });
  assert.deepEqual(parseAnswer("9 ghante", "any", "work_entry", T), { ok: true, hours: 9 });
  assert.equal(parseAnswer("800", "any", "work_entry", T).ok, false);   // hours or rupees? ask
  assert.deepEqual(parseAnswer("800", "any", "payment_entry", T), { ok: true, amountPaise: 80000 });
  assert.deepEqual(parseAnswer("kal", "date", "work_entry", T), { ok: true, date: "2026-11-26" });
});

test("confirmation commands", () => {
  for (const s of ["haan", "हाँ", "हां जी", "yes", "theek hai", "sahi hai", "kar do"]) assert.equal(decide(s), "yes", s);
  assert.equal(decide("nahi"), "no"); assert.equal(decide("नहीं"), "no");
  for (const s of ["cancel", "रद्द करो", "rehne do", "mat karo"]) assert.equal(decide(s), "cancel", s);
  for (const s of ["badlo", "बदलो", "galat hai", "sahi nahi hai"]) assert.equal(decide(s), "change", s);
  assert.equal(decide("kuch aur"), "unclear");
  assert.equal(decideAll(["haan", "nahi"]), "unclear");   // alternatives disagree -> never confirm
  assert.equal(decideAll(["haan", "blah"]), "yes");
});

test("money text helpers use integers only", () => {
  assert.equal(rupeesTextToPaise("700"), 70000); assert.equal(rupeesTextToPaise("₹1,200.5"), 120050);
  assert.equal(rupeesTextToPaise("700.555"), null); assert.equal(rupeesTextToPaise("abc"), null); assert.equal(rupeesTextToPaise("-5"), null);
  assert.equal(formatRupees(70000), "₹700"); assert.equal(formatRupees(12345678), "₹1,23,456.78");
});
test("validatePending", () => {
  const base: Pending = { kind: "work_entry", requestId: "x", date: T, dateConfirmed: true, hours: 8, amountPaise: 70000, wageUnknown: false, transcript: "t", asking: null, tries: {} };
  assert.deepEqual(validatePending(base, T), {});
  assert.equal(validatePending({ ...base, hours: null }, T).hours, "hours-missing");
  assert.equal(validatePending({ ...base, hours: 25 }, T).hours, "hours-range");
  assert.equal(validatePending({ ...base, amountPaise: null }, T).amount, "amount-missing");
  assert.deepEqual(validatePending({ ...base, amountPaise: null, wageUnknown: true }, T), {});
  assert.equal(validatePending({ ...base, date: "2027-01-01" }, T).date, "date");
  assert.equal(validatePending({ ...base, kind: "payment_entry", amountPaise: 0 }, T).amount, "amount-range");
});
