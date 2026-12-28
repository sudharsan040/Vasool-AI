import { db, now } from "../db.js";
import { POLICY, daysBetween } from "./policy.js";
import type { Invoice, Customer } from "../types.js";

export interface InvoiceEligibility {
  invoice: Invoice;
  eligible: boolean;
  daysOverdue: number;
  reason: string;
}

/**
 * Per-invoice eligibility, independent of other invoices (PRD step 3).
 * An invoice is eligible when: overdue by at least the first-follow-up threshold
 * (or a retry window has elapsed since the last attempt), not paid, not paused,
 * and not already in an active commitment/callback window that hasn't lapsed.
 */
export function evaluateInvoiceEligibility(invoice: Invoice): InvoiceEligibility {
  const today = now();
  const due = new Date(invoice.due_date);
  const daysOverdue = daysBetween(today, due);

  if (invoice.financial_state === "paid") {
    return { invoice, eligible: false, daysOverdue, reason: "paid" };
  }
  if (invoice.operational_state === "paused") {
    return { invoice, eligible: false, daysOverdue, reason: invoice.pause_reason || "paused" };
  }
  if (invoice.operational_state === "closed") {
    return { invoice, eligible: false, daysOverdue, reason: "closed" };
  }
  if (daysOverdue < POLICY.firstFollowUpDaysAfterDue) {
    return { invoice, eligible: false, daysOverdue, reason: "not yet due for first follow-up" };
  }

  // Active commitment not yet lapsed -> not eligible, still collectible later.
  const activeCommitment = db
    .prepare(
      "SELECT * FROM commitment WHERE invoice_id = ? AND status = 'active' ORDER BY commit_date DESC LIMIT 1"
    )
    .get(invoice.id) as { commit_date: string } | undefined;
  if (activeCommitment) {
    const commitDate = new Date(activeCommitment.commit_date);
    if (commitDate.getTime() >= today.getTime()) {
      return { invoice, eligible: false, daysOverdue, reason: "awaiting active commitment" };
    }
  }

  // Scheduled callback in the future -> not eligible yet.
  const activeCallback = db
    .prepare(
      "SELECT * FROM callback WHERE customer_id = ? AND status = 'scheduled' ORDER BY requested_at DESC LIMIT 1"
    )
    .get(invoice.customer_id) as { requested_at: string } | undefined;
  if (activeCallback && new Date(activeCallback.requested_at).getTime() >= today.getTime()) {
    return { invoice, eligible: false, daysOverdue, reason: "callback scheduled" };
  }

  // Attempt-limit escalation already open -> not eligible, awaiting human review.
  const openEscalation = db
    .prepare("SELECT * FROM escalation WHERE invoice_id = ? AND status = 'open'")
    .get(invoice.id);
  if (openEscalation) {
    return { invoice, eligible: false, daysOverdue, reason: "open escalation, awaiting review" };
  }

  // No-answer retry cooldown: don't re-call about this invoice again until the
  // retry window has elapsed since the most recent no-answer attempt (PRD §3:
  // "retry after 2 days without an answer").
  const lastNoAnswerCall = db
    .prepare(
      `SELECT * FROM call WHERE customer_id = ? AND status = 'completed' AND outcome = 'no_answer'
       AND invoice_ids LIKE ? ORDER BY ended_at DESC LIMIT 1`
    )
    .get(invoice.customer_id, `%${invoice.id}%`) as { ended_at: string } | undefined;
  if (lastNoAnswerCall) {
    const daysSinceAttempt = daysBetween(today, new Date(lastNoAnswerCall.ended_at));
    if (daysSinceAttempt < POLICY.retryAfterDaysNoAnswer) {
      return { invoice, eligible: false, daysOverdue, reason: "within no-answer retry cooldown" };
    }
  }

  return { invoice, eligible: true, daysOverdue, reason: `${daysOverdue} days overdue` };
}

export function getCustomerEligibility(customerId: string) {
  const invoices = db
    .prepare("SELECT * FROM invoice WHERE customer_id = ? ORDER BY due_date ASC")
    .all(customerId) as Invoice[];
  const results = invoices.map(evaluateInvoiceEligibility);
  const eligible = results.filter((r) => r.eligible);
  return {
    all: results,
    eligible,
    eligibleTotal: eligible.reduce((sum, r) => sum + r.invoice.outstanding_amount, 0),
  };
}

export function canInitiateCallForCustomer(customerId: string): { ok: boolean; reason?: string } {
  const customer = db.prepare("SELECT * FROM customer WHERE id = ?").get(customerId) as
    | Customer
    | undefined;
  if (!customer) return { ok: false, reason: "customer not found" };
  if (customer.opted_out) return { ok: false, reason: "customer opted out" };
  if (!customer.contact_verified || !customer.contact_consent) {
    return { ok: false, reason: "contact not verified or consent not recorded" };
  }
  const activeCall = db
    .prepare(
      "SELECT * FROM call WHERE customer_id = ? AND status IN ('queued','in_progress') LIMIT 1"
    )
    .get(customerId);
  if (activeCall) return { ok: false, reason: "an active call already exists for this customer" };
  return { ok: true };
}
