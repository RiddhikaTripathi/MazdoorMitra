/** Browser SpeechRecognition (Web Speech API) wrapper. Chrome/Edge/Android Chrome; Safari is partial; Firefox has none. */
import type { MicError, RecCallbacks, Recognizer } from "../logic/ports.ts";

interface SRResult { isFinal: boolean; length: number; [i: number]: { transcript: string; confidence: number } }
interface SREvent { resultIndex: number; results: { length: number; [i: number]: SRResult } }
interface SRInstance {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: SREvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type SRCtor = new () => SRInstance;

const mapError = (e: string): MicError =>
  e === "not-allowed" || e === "service-not-allowed" ? "denied" : e === "audio-capture" ? "no-mic"
  : e === "network" ? "network" : e === "no-speech" ? "no-speech" : e === "aborted" ? "aborted" : "unknown";

export function createRecognizer(): Recognizer | null {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  let current: SRInstance | null = null;
  const detach = (r: SRInstance) => { r.onresult = null; r.onerror = null; r.onend = null; };
  return {
    start(lang: string, cb: RecCallbacks) {
      if (current) { detach(current); try { current.abort(); } catch { /* ignore */ } }
      const r = new Ctor();
      current = r;
      r.lang = lang; r.continuous = false; r.interimResults = true; r.maxAlternatives = 3;
      let settled = false;
      r.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) {
            settled = true;
            const alts = [];
            for (let j = 0; j < res.length; j++) alts.push({ transcript: res[j].transcript, confidence: res[j].confidence });
            cb.onFinal(alts);
          } else interim += res[0].transcript;
        }
        if (interim) cb.onInterim(interim);
      };
      r.onerror = (e) => { settled = true; cb.onError(mapError(e.error)); };
      r.onend = () => { if (!settled) cb.onEnd(); };
      r.start();   // may throw InvalidStateError; the controller catches it
    },
    stop() { current?.stop(); },
    abort() { if (current) { const r = current; current = null; detach(r); try { r.abort(); } catch { /* ignore */ } } },
  };
}
