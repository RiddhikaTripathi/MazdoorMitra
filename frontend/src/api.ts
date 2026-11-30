import type { Api } from "./logic/ports.ts";
import { ApiError, NetworkError } from "./logic/errors.ts";
import type { HistoryItem, PaymentPayload, SaveResponse, Summary, WorkPayload, Worker } from "./types.ts";

async function req<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, body === undefined ? undefined
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch { throw new NetworkError("Could not reach the server."); }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* non-JSON body */ }
  if (!res.ok) {
    const d = (data as { detail?: unknown } | null)?.detail;
    throw new ApiError(typeof d === "string" ? d : d ? JSON.stringify(d) : `Server error (${res.status})`, res.status);
  }
  if (data === null) throw new ApiError("Unexpected server response.", 502);
  return data as T;
}

/** Thin client over the existing Phase 2 endpoints (contracts unchanged). Amounts are integer paise. */
export const api: Api = {
  worker: () => req<Worker>("/api/worker/demo"),
  summary: (id) => req<Summary>(`/api/summary/${id}`),
  history: async (id, limit = 20) => (await req<{ items: HistoryItem[] }>(`/api/history/${id}?limit=${limit}&order=desc`)).items,
  saveWork: (p: WorkPayload) => req<SaveResponse>("/api/work-records", p),
  savePayment: (p: PaymentPayload) => req<SaveResponse>("/api/payments", p),
};
