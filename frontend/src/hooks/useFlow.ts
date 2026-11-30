import { useEffect, useRef, useSyncExternalStore } from "react";
import { api } from "../api.ts";
import { FlowController } from "../logic/flow.ts";
import type { LangId } from "../types.ts";
import { createRecognizer } from "../voice/recognition.ts";
import { createSpeaker } from "../voice/synthesis.ts";

const KEY = "mazdoormitra.lang";
function loadLang(): LangId {
  try { const v = localStorage.getItem(KEY); if (v === "hi" || v === "hinglish") return v; } catch { /* storage blocked */ }
  return "hinglish";
}
export function useFlow() {
  const ref = useRef<FlowController | null>(null);
  if (ref.current === null) ref.current = new FlowController({ api, recognizer: createRecognizer(), speaker: createSpeaker() }, loadLang());
  const ctl = ref.current;
  const state = useSyncExternalStore(ctl.subscribe, ctl.getSnapshot, ctl.getSnapshot);
  useEffect(() => { void ctl.init(); }, [ctl]);
  const setLang = (l: LangId) => { ctl.setLang(l); try { localStorage.setItem(KEY, l); } catch { /* ignore */ } };
  return { ctl, state, setLang };
}
