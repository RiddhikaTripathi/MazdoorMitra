import type { Phase } from "../types.ts";

interface Props { phase: Phase; label: string; onClick: () => void }

export function MicButton({ phase, label, onClick }: Props) {
  const busy = phase === "processing" || phase === "saving";
  return (
    <button type="button" className={`mic mic-${phase}`} onClick={onClick} disabled={busy}
      aria-label={label} aria-pressed={phase === "listening"}>
      {busy ? <span className="spinner" aria-hidden="true" />
        : phase === "listening" ? (
          <svg viewBox="0 0 24 24" width="64" height="64" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="72" height="72" aria-hidden="true">
            <path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V22h2v-3.08A7 7 0 0 0 19 12h-2z" />
          </svg>
        )}
    </button>
  );
}
