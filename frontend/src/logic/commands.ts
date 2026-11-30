/** Spoken confirmation commands: Haan / Nahi / Badlo / Cancel (Hindi, Hinglish, English). */
import * as L from "./lexicon.ts";

export type Decision = "yes" | "no" | "cancel" | "change" | "unclear";
const YES = L.words("haan han haa ha ji haanji yes yeah ok okay confirm save theek thik sahi correct सही हाँ हां जी ठीक हा हाँजी kar karo karlo kardo कर करो");
const CANCEL = L.words("cancel cancle kaincel कैंसल रद्द radd chhodo chodo छोड़ो छोडो band stop रहने raho rehne mat मत bhool");
const CHANGE = L.words("badlo badal badlna badalna बदलो बदल change edit sudharo sudhar सुधारो galat गलत wrong");
const RIGHT = L.words("sahi theek thik सही ठीक");

export function decide(text: string): Decision {
  const t = L.tokenize(text);
  const any = (s: Set<string>) => t.some((x) => s.has(x));
  if (any(CANCEL)) return "cancel";
  if (any(CHANGE)) return "change";
  if (any(L.NO)) return any(RIGHT) ? "change" : "no";       // "sahi nahi" = not right -> change
  if (any(YES)) return "yes";
  return "unclear";
}

/** Decide across recognition alternatives. If they disagree (e.g. "haan" vs "nahi") it is UNCLEAR: never guess a confirmation. */
export function decideAll(texts: string[]): Decision {
  const set = new Set<Decision>();
  for (const x of texts) {
    const d = decide(x);
    if (d !== "unclear") set.add(d === "no" ? "cancel" : d); // no and cancel both discard
  }
  if (set.size !== 1) return "unclear";
  const d = [...set][0];
  return d === "cancel" ? (texts.some((x) => decide(x) === "no") && !texts.some((x) => decide(x) === "cancel") ? "no" : "cancel") : d;
}
