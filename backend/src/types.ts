export type Language = "en" | "hi" | "ta";

export interface Business {
  id: string;
  name: string;
  collection_identity: string;
  test_contact_email: string | null;
  created_at: string;
}

export interface Customer {
  id: string;
  business_id: string;
  display_name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  preferred_language: Language;
  contact_verified: 0 | 1;
  contact_consent: 0 | 1;
  opted_out: 0 | 1;
  suppressed_reason: string | null;
  created_at: string;
}

export type FinancialState = "unpaid" | "partially_paid" | "paid";
export type OperationalState =
  | "eligible"
  | "not_due"
  | "queued"
  | "committed"
  | "callback_scheduled"
  | "paused"
  | "closed";

export interface Invoice {
  id: string;
  business_id: string;
  customer_id: string;
  invoice_number: string;
  invoice_date: string | null;
  due_date: string;
  original_amount: number;
  outstanding_amount: number;
  currency: string;
  notes: string | null;
  file_reference: string | null;
  financial_state: FinancialState;
  operational_state: OperationalState;
  pause_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface Call {
  id: string;
  business_id: string;
  customer_id: string;
  origin: "manual" | "automated";
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  scheduled_at: string;
  started_at: string | null;
  ended_at: string | null;
  invoice_ids: string; // JSON
  summary: string | null;
  outcome: string | null;
  attempt_number: number;
  state_json: string;
  created_at: string;
}

export interface Escalation {
  id: string;
  business_id: string;
  customer_id: string;
  invoice_id: string | null;
  call_id: string | null;
  reason: string;
  detail: string | null;
  status: "open" | "resolved";
  resolution: string | null;
  resolved_at: string | null;
  created_at: string;
}
