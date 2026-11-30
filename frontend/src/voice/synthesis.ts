/** Browser SpeechSynthesis wrapper: prefers a Hindi voice, falls back gracefully, never throws. */
import type { Speaker } from "../logic/ports.ts";

export function createSpeaker(): Speaker | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return null;
  const synth = window.speechSynthesis;

  const loadVoices = (): Promise<SpeechSynthesisVoice[]> => {
    const now = synth.getVoices();
    if (now.length) return Promise.resolve(now);
    return new Promise((resolve) => {   // Chrome fills the list asynchronously
      const t = setTimeout(() => resolve(synth.getVoices()), 1500);
      synth.addEventListener("voiceschanged", () => { clearTimeout(t); resolve(synth.getVoices()); }, { once: true });
    });
  };
  const same = (v: SpeechSynthesisVoice, l: string) => v.lang.replace("_", "-").toLowerCase() === l.toLowerCase();
  const pick = (vs: SpeechSynthesisVoice[], langs: string[]) => {
    for (const l of langs) { const v = vs.find((x) => same(x, l)); if (v) return v; }
    for (const l of langs) { const p = l.slice(0, 2).toLowerCase(); const v = vs.find((x) => x.lang.toLowerCase().startsWith(p)); if (v) return v; }
    return undefined;
  };

  return {
    async speak(text, langs) {
      try {
        synth.cancel();
        const voices = await loadVoices();
        if (!voices.length) return { ok: false };          // engine present but no voices installed
        const u = new SpeechSynthesisUtterance(text);
        const v = pick(voices, langs);
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = langs[0];
        u.rate = 0.92;
        return await new Promise<{ ok: boolean }>((resolve) => {
          const guard = setTimeout(() => resolve({ ok: true }), Math.min(25000, 4000 + text.length * 120)); // some engines never fire 'end'
          u.onend = () => { clearTimeout(guard); resolve({ ok: true }); };
          u.onerror = (e) => { clearTimeout(guard); resolve({ ok: e.error === "canceled" || e.error === "interrupted" }); };
          synth.speak(u);
        });
      } catch { return { ok: false }; }
    },
    cancel() { try { synth.cancel(); } catch { /* ignore */ } },
  };
}
