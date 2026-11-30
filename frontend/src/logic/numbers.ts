/** Hindi / Hinglish / English number-word parser. Values are integers in HUNDREDTHS (=paise for rupees),
 *  so "dedh sau" -> 15000 (₹150) and 8 hours -> 800. No floating point anywhere. */
import { CURRENCY, HOURS, PAISE, norm, words } from "./lexicon.ts";

const ROMAN = [
  "ek/ik do/doh teen/tin char/chaar paanch/panch/paach chhe/chhah/chah/cheh/chhay saat/sat aath/aat nau das",
  "gyarah/gyaarah barah/baarah terah/tairah chaudah pandrah solah satrah atharah/athara unnis/unnees bees",
  "ikkis/ikkees baais/baaees teis/teees chaubis/chaubees pachchis/pachis/pachees chhabbis/chabbis sattais/sattaees atthais/athais untis/unatis tees",
  "ikatis/iktis battis/batees taintis/tentis chauntis/chautis paintis/pentis chhattis/chhatis saintis/sentis adtis/adhtis untalis/unchalis chalis",
  "iktalis/ikatalis bayalis/bayalees taintalis/tentalis chauvalis/chavalis paintalis/pentalis chhiyalis/chhiyaalis saintalis adtalis unchas pachas",
  "ikyavan/ikyawan bavan/baavan tirpan/trepan chauvan pachpan chhappan/chappan sattavan/satavan atthavan/athavan unsath/unsaath saath/sath",
  "iksath basath tirsath chausath painsath chhiyasath sadsath adsath unhattar sattar",
  "ikhattar bahattar tihattar chauhattar pachhattar chhihattar satattar athattar unyasi assi",
  "ikyasi bayasi tirasi chaurasi pachasi chhiyasi sattasi atthasi navasi nabbe",
  "ikyanave baanave tiranave chauranave pachanave chhiyanave sattanave atthanave ninyanave",
];
const DEVA = [
  "एक दो तीन चार पांच/पाँच छह/छः/छे सात आठ नौ दस",
  "ग्यारह बारह तेरह चौदह पंद्रह/पन्द्रह सोलह सत्रह अठारह उन्नीस बीस",
  "इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस",
  "इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस",
  "इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास",
  "इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ",
  "इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर",
  "इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी",
  "इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे",
  "इक्यानवे बानवे तिरानवे चौरानवे पंचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे",
];
const ENGLISH_UNITS = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const ENGLISH_TENS = ["thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

export const UNIT = new Map<string, number>();
export const UNIT_CONFLICTS: string[] = []; // spelling variants that map to two different numbers (tested to be empty)
function put(w: string, v: number) {
  const k = norm(w);
  if (UNIT.has(k) && UNIT.get(k) !== v) UNIT_CONFLICTS.push(k);
  UNIT.set(k, v);
}
function add(entry: string, v: number) { for (const w of entry.split("/")) put(w, v); }
for (const table of [ROMAN, DEVA]) table.forEach((row, r) => row.split(" ").forEach((e, c) => add(e, r * 10 + c + 1)));
ENGLISH_UNITS.forEach((w, i) => put(w, i + 1));
ENGLISH_TENS.forEach((w, i) => put(w, (i + 3) * 10));

const SCALE = new Map<string, number>();
for (const w of ["sau", "सौ", "hundred"]) SCALE.set(norm(w), 100);
for (const w of ["hazaar", "hazar", "hajar", "हजार", "हज़ार", "thousand"]) SCALE.set(norm(w), 1000);
for (const w of ["lakh", "lac", "laakh", "लाख"]) SCALE.set(norm(w), 100000);

const HALF_FIRST = new Map<string, number>(); // dedh = 1.5, dhai = 2.5 (hundredths)
for (const w of ["dedh", "derh", "डेढ़", "डेढ"]) HALF_FIRST.set(norm(w), 150);
for (const w of ["dhai", "dhaai", "ढाई"]) HALF_FIRST.set(norm(w), 250);
const SADHE = words("sadhe saadhe saade साढ़े साढे");
/** Words we recognise as numbers but do NOT support (sava = 1.25, paune = x-0.25). Never guess them. */
const UNSUPPORTED = words("sava sawa paune pone paun सवा पौने पौन");
/** Words that are also ordinary Hindi (kar DO, SAATH = with): numeric only when followed by a unit word. */
const AMBIGUOUS = words("do doh ek ik sath saath दो एक साठ");
const ENGLISH_TENS_SET = new Set(["twenty", ...ENGLISH_TENS]);
const DIGITS = /^\d+(\.\d+)?$/;

export interface NumRun {
  start: number; end: number; valueH: number;
  endsWithScale: boolean; unsupported: boolean; badDecimals: boolean;
}

export function digitsToHundredths(t: string): number | null {
  const [whole, frac = ""] = t.split(".");
  if (frac.length > 2) return null;
  const v = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(v) ? v : null;
}

function isNumTok(tokens: string[], i: number): boolean {
  const t = tokens[i];
  if (DIGITS.test(t) || SCALE.has(t) || HALF_FIRST.has(t) || SADHE.has(t) || UNSUPPORTED.has(t)) return true;
  if (!UNIT.has(t)) return false;
  if (!AMBIGUOUS.has(t)) return true;
  const next = tokens[i + 1];
  return next !== undefined && (HOURS.has(next) || CURRENCY.has(next) || PAISE.has(next) || SCALE.has(next));
}

export function findNumberRuns(tokens: string[]): NumRun[] {
  const runs: NumRun[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (!isNumTok(tokens, i)) { i++; continue; }
    let total = 0, current = 0, lastUnit = false, sadhe = false, scaleLast = false;
    let unsupported = false, badDecimals = false, j = i;
    for (; j < tokens.length; j++) {
      const t = tokens[j];
      if (!isNumTok(tokens, j)) break;
      if (DIGITS.test(t)) {
        if (lastUnit) break;
        const h = digitsToHundredths(t);
        if (h === null) badDecimals = true; else current += h;
        lastUnit = true; scaleLast = false;
      } else if (UNSUPPORTED.has(t)) { unsupported = true; lastUnit = true; scaleLast = false; }
      else if (SADHE.has(t)) { sadhe = true; scaleLast = false; }
      else if (HALF_FIRST.has(t)) { if (lastUnit) break; current += HALF_FIRST.get(t)!; lastUnit = true; scaleLast = false; }
      else if (UNIT.has(t)) {
        const v = UNIT.get(t)!;
        const tensThenUnit = lastUnit && ENGLISH_TENS_SET.has(tokens[j - 1]) && v < 10;
        if (lastUnit && !tensThenUnit) break;
        current += v * 100 + (sadhe ? 50 : 0); sadhe = false; lastUnit = true; scaleLast = false;
      } else {
        const mult = SCALE.get(t)!;
        if (mult === 100) current = (current === 0 ? 100 : current) * 100;
        else { total += (current === 0 ? 100 : current) * mult; current = 0; }
        lastUnit = false; scaleLast = true;
      }
    }
    if (sadhe) unsupported = true; // "sadhe" with nothing after it
    runs.push({ start: i, end: j - 1, valueH: total + current, endsWithScale: scaleLast, unsupported, badDecimals });
    i = j;
  }
  return runs;
}
