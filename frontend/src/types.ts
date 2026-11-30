export type LangId = "hi" | "hinglish";
export type Field = "date" | "hours" | "wage" | "amount" | "any";

export interface Worker { id: number; display_name: string; preferred_language: string; created_at: string }
export interface Summary {
  worker_id: number; currency: string; label: string; disclaimer: string;
  total_agreed_paise: number; total_paid_paise: number; outstanding_paise: number; overpaid_paise: number;
  balance_status: "no_records" | "no_amounts" | "outstanding" | "settled" | "overpaid";
  workdays: number; work_record_count: number; payment_count: number; incomplete_wage_count: number;
  display: { total_agreed: string; total_paid: string; outstanding: string; overpaid: string };
  spoken_hi: string;
}
export interface HistoryItem {
  type: "work" | "payment"; id: number; date: string; hours_worked: number | null;
  amount_paise: number | null; amount_display: string | null; description: string; raw_transcript: string; created_at: string;
}
export interface SaveResponse { saved: boolean; duplicate: boolean; record: Record<string, unknown>; summary: Summary }

export interface WorkPayload {
  worker_id: number; work_date: string; hours_worked: number; agreed_wage_paise: number | null;
  raw_transcript: string; client_request_id: string; confirmed: true;
}
export interface PaymentPayload {
  worker_id: number; payment_date: string; amount_paise: number;
  raw_transcript: string; client_request_id: string; confirmed: true;
}

export interface Pending {
  kind: "work_entry" | "payment_entry";
  requestId: string;            // idempotency key; regenerated whenever the content changes
  date: string;                 // YYYY-MM-DD (Asia/Kolkata)
  dateConfirmed: boolean;       // false when the spoken date was unclear
  hours: number | null;
  amountPaise: number | null;   // work: agreed total wage; payment: amount received
  wageUnknown: boolean;         // worker said the wage is not fixed/known -> saved as null, never guessed
  transcript: string;
  asking: Field | null;
  tries: Partial<Record<Field, number>>;
}
export type Phase = "idle" | "listening" | "processing" | "confirming" | "saving" | "success" | "error";
export type MicIssue = "denied" | "no-mic" | "network" | "unsupported" | "no-speech";
