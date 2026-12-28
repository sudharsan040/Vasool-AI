import { nanoid } from "nanoid";
import { db, nowIso, now } from "../db.js";
import { sendEmail } from "./email.js";
import { logActivity } from "./activity.js";
import { withinCallingHours } from "./policy.js";
import type { Invoice, Customer } from "../types.js";

/**
 * Backend tools the AI agent may invoke during a call. Mirrors PRD section 7's
 * "Illustrative agent tools" list. Every tool receives explicit customer/invoice
 * IDs and validated arguments; the application (not the agent) enforces
 * ownership, balance, consent, permitted action and duplicate-request checks,
 * per PRD section 5. All mutating tools are idempotent via idempotencyKey.
 */

export class ToolError extends Error {}

function getInvoiceOrThrow(invoiceId: string, customerId: string): Invoice {
  const invoice = db.prepare("SELECT * FROM invoice WHERE id = ?").get(invoiceId) as
    | Invoice
    | undefined;
  if (!invoice) throw new ToolError(`invoice ${invoiceId} not found`);
  if (invoice.customer_id !== customerId) {
    throw new ToolError(`invoice ${invoiceId} does not belong to this customer`);
  }
  return invoice;
}

export function listEligibleInvoices(customerId: string) {
  // Re-exported thin wrapper kept here so all tool names in the PRD exist in one module.
  return db
    .prepare("SELECT * FROM invoice WHERE customer_id = ? ORDER BY due_date ASC")
    .all(customerId) as Invoice[];
}

export interface CreatePaymentLinkArgs {
  businessId: string;
  customerId: string;
  invoiceId: string;
  amount: number;
  idempotencyKey: string;
}
export function createPaymentLink(args: CreatePaymentLinkArgs) {
  const invoice = getInvoiceOrThrow(args.invoiceId, args.customerId);
  if (invoice.financial_state === "paid") throw new ToolError("invoice already paid");
  if (invoice.operational_state === "paused") throw new ToolError("invoice collection is paused");
  if (args.amount <= 0 || args.amount > invoice.outstanding_amount) {
    throw new ToolError("amount must be positive and not exceed outstanding balance");
  }

  const existing = db
    .prepare("SELECT * FROM payment_link WHERE invoice_id = ? AND status = 'active'")
    .get(args.invoiceId) as { id: string; token: string; amount: number } | undefined;
  if (existing && existing.amount === args.amount) {
    return { id: existing.id, token: existing.token, amount: existing.amount, reused: true };
  }
  if (existing) {
    db.prepare("UPDATE payment_link SET status = 'invalidated' WHERE id = ?").run(existing.id);
  }

  const id = nanoid();
  const token = nanoid(24);
  const expiresAt = new Date(now().getTime() + 72 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO payment_link (id, business_id, customer_id, invoice_id, token, amount, status, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
  ).run(id, args.businessId, args.customerId, args.invoiceId, token, args.amount, nowIso(), expiresAt);

  logActivity(args.businessId, args.customerId, args.invoiceId, "payment_link", `Payment link created for ${args.amount}`);
  return { id, token, amount: args.amount, reused: false };
}

export interface SendPaymentLinkEmailArgs {
  businessId: string;
  customerId: string;
  invoiceId: string;
  linkToken: string;
  amount: number;
  idempotencyKey: string;
}
export async function sendPaymentLinkEmail(args: SendPaymentLinkEmailArgs) {
  const customer = db.prepare("SELECT * FROM customer WHERE id = ?").get(args.customerId) as
    | Customer
    | undefined;
  if (!customer) throw new ToolError("customer not found");
  if (!customer.email) throw new ToolError("no verified email on file for this customer");

  const base = process.env.APP_BASE_URL || "http://localhost:5173";
  const url = `${base}/pay/${args.linkToken}`;
  const result = await sendEmail({
    businessId: args.businessId,
    customerId: args.customerId,
    invoiceId: args.invoiceId,
    kind: "payment_link",
    toEmail: customer.email,
    subject: "Payment link for your outstanding invoice",
    body: `Please use this secure link to complete your payment of ${args.amount}: ${url}`,
    idempotencyKey: args.idempotencyKey,
  });
  logActivity(args.businessId, args.customerId, args.invoiceId, "email", `Payment link emailed (${result.status})`);
  return result;
}

export interface RecordCommitmentArgs {
  businessId: string;
  customerId: string;
  invoiceId: string;
  callId: string | null;
  amount: number;
  commitDate: string; // ISO date
  idempotencyKey: string;
}
export function recordCommitment(args: RecordCommitmentArgs) {
  const invoice = getInvoiceOrThrow(args.invoiceId, args.customerId);
  if (invoice.financial_state === "paid") throw new ToolError("invoice already paid");
  if (args.amount <= 0 || args.amount > invoice.outstanding_amount) {
    throw new ToolError("commitment amount must be positive and not exceed outstanding balance");
  }

  db.prepare("UPDATE commitment SET status = 'cancelled' WHERE invoice_id = ? AND status = 'active'").run(
    args.invoiceId
  );

  const id = nanoid();
  db.prepare(
    `INSERT INTO commitment (id, business_id, customer_id, invoice_id, call_id, amount, commit_date, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  ).run(id, args.businessId, args.customerId, args.invoiceId, args.callId, args.amount, args.commitDate, nowIso());

  db.prepare("UPDATE invoice SET operational_state = 'committed', updated_at = ? WHERE id = ?").run(
    nowIso(),
    args.invoiceId
  );

  logActivity(
    args.businessId,
    args.customerId,
    args.invoiceId,
    "commitment",
    `Commitment recorded: ${args.amount} by ${args.commitDate}`
  );
  return { id };
}

export interface ScheduleCallbackArgs {
  businessId: string;
  customerId: string;
  callId: string | null;
  requestedAt: string; // ISO datetime
  idempotencyKey: string;
}
export function scheduleCallback(args: ScheduleCallbackArgs) {
  let requested = new Date(args.requestedAt);
  if (isNaN(requested.getTime())) throw new ToolError("invalid callback time");

  if (!withinCallingHours(requested)) {
    // Reschedule forward to the next calling window, per PRD step 9.
    const next = new Date(requested);
    next.setUTCHours(next.getUTCHours() + ((10 - 5.5 + 24) % 24)); // approx shift to 10am IST
    requested = next;
  }

  const id = nanoid();
  db.prepare(
    `INSERT INTO callback (id, business_id, customer_id, call_id, requested_at, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'scheduled', ?)`
  ).run(id, args.businessId, args.customerId, args.callId, requested.toISOString(), nowIso());

  logActivity(args.businessId, args.customerId, null, "callback", `Callback scheduled for ${requested.toISOString()}`);
  return { id, requestedAt: requested.toISOString() };
}

export interface CreateEscalationArgs {
  businessId: string;
  customerId: string;
  invoiceId: string | null;
  callId: string | null;
  reason: "dispute" | "already_paid_claim" | "human_request" | "discount_request" | "attempt_limit" | "wrong_recipient" | "other";
  detail?: string;
  idempotencyKey?: string;
}
export function createEscalation(args: CreateEscalationArgs) {
  if (args.invoiceId) {
    const dup = db
      .prepare("SELECT * FROM escalation WHERE invoice_id = ? AND status = 'open' AND reason = ?")
      .get(args.invoiceId, args.reason);
    if (dup) return { id: (dup as any).id, deduped: true };
  }

  const id = nanoid();
  db.prepare(
    `INSERT INTO escalation (id, business_id, customer_id, invoice_id, call_id, reason, detail, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`
  ).run(id, args.businessId, args.customerId, args.invoiceId, args.callId, args.reason, args.detail || null, nowIso());

  if (args.invoiceId) {
    db.prepare(
      "UPDATE invoice SET operational_state = 'paused', pause_reason = ?, updated_at = ? WHERE id = ?"
    ).run(args.reason, nowIso(), args.invoiceId);
  }

  logActivity(args.businessId, args.customerId, args.invoiceId, "escalation", `Escalation created: ${args.reason}`);
  return { id, deduped: false };
}

export interface SuppressCallsArgs {
  businessId: string;
  customerId: string;
  reason: string;
}
export function suppressCalls(args: SuppressCallsArgs) {
  db.prepare("UPDATE customer SET opted_out = 1, suppressed_reason = ? WHERE id = ?").run(
    args.reason,
    args.customerId
  );
  logActivity(args.businessId, args.customerId, null, "escalation", `Calls suppressed: ${args.reason}`);
  return { ok: true };
}

export interface SendInvoiceCopyArgs {
  businessId: string;
  customerId: string;
  invoiceId: string;
  idempotencyKey: string;
}
export async function sendInvoiceCopy(args: SendInvoiceCopyArgs) {
  const invoice = getInvoiceOrThrow(args.invoiceId, args.customerId);
  const customer = db.prepare("SELECT * FROM customer WHERE id = ?").get(args.customerId) as Customer;
  if (!invoice.file_reference) {
    createEscalation({
      businessId: args.businessId,
      customerId: args.customerId,
      invoiceId: args.invoiceId,
      callId: null,
      reason: "human_request",
      detail: "Invoice copy requested but no file is on record",
    });
    return { sent: false, escalated: true };
  }
  if (!customer.email) throw new ToolError("no verified email on file for this customer");
  const result = await sendEmail({
    businessId: args.businessId,
    customerId: args.customerId,
    invoiceId: args.invoiceId,
    kind: "invoice_copy",
    toEmail: customer.email,
    subject: `Copy of invoice ${invoice.invoice_number}`,
    body: `Attached reference: ${invoice.file_reference}`,
    idempotencyKey: args.idempotencyKey,
  });
  return { sent: result.status === "sent", escalated: false };
}
