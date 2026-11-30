import { ConfirmCard } from "./components/ConfirmCard.tsx";
import { Dashboard } from "./components/Dashboard.tsx";
import { History } from "./components/History.tsx";
import { MicButton } from "./components/MicButton.tsx";
import { TextFallback } from "./components/TextFallback.tsx";
import { useFlow } from "./hooks/useFlow.ts";
import { T } from "./logic/i18n.ts";
import { todayIST } from "./logic/pending.ts";
import type { LangId } from "./types.ts";

const LANGS: { id: LangId; label: string }[] = [{ id: "hi", label: "हिन्दी" }, { id: "hinglish", label: "Hinglish" }];

export default function App() {
  const { ctl, state: s, setLang } = useFlow();
  const t = T[s.lang], ui = t.ui, today = todayIST();
  const status = ui[s.phase] ?? ui.idle;
  const micLabel = s.phase === "listening" ? ui.stop : ui.idle;

  return (
    <main className="app" lang={s.lang === "hi" ? "hi" : "en-IN"}>
      <header>
        <div>
          <h1>MazdoorMitra</h1>
          <p className="tagline">{ui.tagline}</p>
        </div>
        <div role="radiogroup" aria-label={ui.language} className="lang">
          {LANGS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={s.lang === l.id}
              className={s.lang === l.id ? "on" : ""} onClick={() => setLang(l.id)}>{l.label}</button>
          ))}
        </div>
      </header>

      <p className="hello">{ui.greetingTitle}{s.worker ? `, ${s.worker.display_name}` : ""} 🙏</p>

      {!s.sttSupported && <p className="banner" role="note">{ui.unsupported}</p>}
      {s.loadError && <p className="banner error" role="alert">{s.loadError}</p>}

      <section className="mic-zone" aria-label="Voice">
        <MicButton phase={s.phase} label={micLabel} onClick={() => ctl.micTap()} />
        <p className={`status status-${s.phase}`} role="status" aria-live="polite">{status}</p>
        {(s.heard || s.interim) && (
          <div className="card heard" aria-label={ui.heard}>
            <span className="muted">{ui.heard}:</span>
            <p lang="hi">{s.interim ? <em>{s.interim}</em> : s.heard}</p>
          </div>
        )}
      </section>

      {s.pending && (
        <ConfirmCard p={s.pending} t={t} today={today} saving={s.phase === "saving"}
          onEdit={(f, v) => ctl.editField(f, v)} onWageUnknown={(v) => ctl.setWageUnknown(v)}
          onConfirm={() => void ctl.confirm()} onChange={() => void ctl.change()} onCancel={() => void ctl.cancel()} />
      )}

      {(s.answer || s.message) && (
        <section className={`card message tone-${s.answer ? "success" : s.message?.tone}`} aria-live="polite">
          <p className="msg-text">{s.answer ?? s.message?.text}</p>
          {s.ttsFailed && <p className="muted">{ui.ttsOff}</p>}
          {s.lastSpoken && <button type="button" className="btn small" onClick={() => ctl.replay()}>🔊 {ui.replay}</button>}
        </section>
      )}
      {s.micIssue && <p className="muted">{ui.micHelp}</p>}

      <TextFallback t={t} lang={s.lang} disabled={s.phase === "saving"} onSubmit={(x) => void ctl.submitText(x)} />

      <Dashboard s={s.summary} t={t} />
      <History items={s.history} t={t} />
      <footer>{ui.footer}</footer>
    </main>
  );
}
