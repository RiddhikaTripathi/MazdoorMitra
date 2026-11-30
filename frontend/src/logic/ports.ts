import type { HistoryItem, PaymentPayload, SaveResponse, Summary, WorkPayload, Worker } from "../types.ts";

export type MicError = "denied" | "no-mic" | "network" | "no-speech" | "aborted" | "unknown";
export interface Alt { transcript: string; confidence: number }
export interface RecCallbacks {
  onInterim(text: string): void; onFinal(alts: Alt[]): void; onError(e: MicError): void; onEnd(): void;
}
export interface Recognizer { start(lang: string, cb: RecCallbacks): void; stop(): void; abort(): void }
export interface Speaker { speak(text: string, langs: string[]): Promise<{ ok: boolean }>; cancel(): void }
export interface Api {
  worker(): Promise<Worker>;
  summary(id: number): Promise<Summary>;
  history(id: number, limit?: number): Promise<HistoryItem[]>;
  saveWork(p: WorkPayload): Promise<SaveResponse>;
  savePayment(p: PaymentPayload): Promise<SaveResponse>;
}
