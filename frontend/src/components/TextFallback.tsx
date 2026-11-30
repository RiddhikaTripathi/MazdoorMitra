import { useState } from "react";
import type { Msgs } from "../logic/i18n.ts";
import type { LangId } from "../types.ts";

const EXAMPLES: Record<LangId, string[]> = {
  hinglish: ["Aaj 8 ghante kaam kiya, 700 rupaye mazdoori tay hui", "Thekedar ne 500 rupaye diye", "Mere kitne paise baaki hain?", "haan", "nahi"],
  hi: ["आज 8 घंटे काम किया, 700 रुपये मजदूरी तय हुई", "ठेकेदार ने 500 रुपये दिए", "मेरे कितने पैसे बाकी हैं?", "हाँ", "नहीं"],
};

export function TextFallback({ t, lang, disabled, onSubmit }: { t: Msgs; lang: LangId; disabled: boolean; onSubmit: (s: string) => void }) {
  const [v, setV] = useState("");
  const send = () => { const s = v.trim(); if (s) { onSubmit(s); setV(""); } };
  return (
    <section className="card text-fallback" aria-labelledby="tf-label">
      <label id="tf-label" htmlFor="tf-input">{t.ui.textLabel}</label>
      <div className="tf-row">
        <input id="tf-input" value={v} placeholder={t.ui.textPlaceholder} lang="hi" autoComplete="off"
          onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} />
        <button type="button" className="btn primary" disabled={disabled || !v.trim()} onClick={send}>{t.ui.send}</button>
      </div>
      <p className="muted">{t.ui.tryTitle}:</p>
      <div className="chips">
        {EXAMPLES[lang].map((x) => <button type="button" key={x} className="chip" onClick={() => setV(x)}>{x}</button>)}
      </div>
    </section>
  );
}
