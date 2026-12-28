import { nanoid } from "nanoid";
import { db, nowIso, now } from "../db.js";
import type { Call, Customer, Invoice } from "../types.js";
import { classifySegment, splitClauses, extractDate } from "./nlp.js";
import {
  createPaymentLink,
  sendPaymentLinkEmail,
  recordCommitment,
  scheduleCallback,
  createEscalation,
  suppressCalls,
  sendInvoiceCopy,
  ToolError,
} from "./tools.js";
import { POLICY } from "./policy.js";
import { logActivity } from "./activity.js";

interface AgentState {
  phase: "verifying" | "discussing" | "closed";
  openInvoiceIds: string[]; // invoices still undiscussed in this call
  resolvedInvoiceIds: string[];
  actions: { label: string; detail: string }[];
}

function loadState(call: Call): AgentState {
  try {
    return JSON.parse(call.state_json);
  } catch {
    return { phase: "verifying", openInvoiceIds: [], resolvedInvoiceIds: [], actions: [] };
  }
}

function saveState(callId: string, state: AgentState) {
  db.prepare("UPDATE call SET state_json = ? WHERE id = ?").run(JSON.stringify(state), callId);
}

function addTurn(callId: string, speaker: "agent" | "customer" | "system", text: string, toolCalls?: unknown) {
  db.prepare(
    `INSERT INTO transcript_turn (id, call_id, speaker, text, tool_calls, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(nanoid(), callId, speaker, text, toolCalls ? JSON.stringify(toolCalls) : null, nowIso());
}

function money(n: number, currency: string) {
  return `${currency === "INR" ? "₹" : currency + " "}${n.toLocaleString("en-IN")}`;
}

function getCall(callId: string): Call {
  const call = db.prepare("SELECT * FROM call WHERE id = ?").get(callId) as Call | undefined;
  if (!call) throw new ToolError("call not found");
  return call;
}

function getInvoices(ids: string[]): Invoice[] {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  return db.prepare(`SELECT * FROM invoice WHERE id IN (${placeholders})`).all(...ids) as Invoice[];
}

/** Opens a call: marks it in_progress and produces the agent's opening line. */
export function startCall(callId: string) {
  const call = getCall(callId);
  const customer = db.prepare("SELECT * FROM customer WHERE id = ?").get(call.customer_id) as Customer;
  const business = db.prepare("SELECT * FROM business WHERE id = ?").get(call.business_id) as {
    collection_identity: string;
  };
  const invoiceIds: string[] = JSON.parse(call.invoice_ids);

  db.prepare("UPDATE call SET status = 'in_progress', started_at = ? WHERE id = ?").run(nowIso(), callId);

  const state: AgentState = { phase: "verifying", openInvoiceIds: invoiceIds, resolvedInvoiceIds: [], actions: [] };
  saveState(callId, state);

  const greeting = `I'm an AI assistant calling on behalf of ${business.collection_identity}. May I confirm that you handle payments for ${customer.display_name}?`;
  addTurn(callId, "agent", greeting);
  return { reply: greeting, phase: state.phase, ended: false };
}

function presentInvoices(callId: string, call: Call, state: AgentState): string {
  const invoices = getInvoices(state.openInvoiceIds);
  if (invoices.length === 0) {
    state.phase = "closed";
    saveState(callId, state);
    return "It looks like there's nothing currently due to discuss. Thank you for your time.";
  }
  const currency = invoices[0].currency;
  const total = invoices.reduce((s, i) => s + i.outstanding_amount, 0);
  const list =
    invoices.length === 1
      ? `invoice ${invoices[0].invoice_number} for ${money(invoices[0].outstanding_amount, currency)}`
      : `${invoices.length} overdue invoices totaling ${money(total, currency)}`;
  state.phase = "discussing";
  saveState(callId, state);
  return `Thank you. You have ${list}. When would you be able to make the payment?`;
}

/** Pick the invoice a customer clause most likely refers to, by amount match first, else the next open invoice. */
function resolveInvoiceForClause(amount: number | null, candidates: Invoice[]): Invoice | null {
  if (candidates.length === 0) return null;
  if (amount != null) {
    const byAmount = candidates.find((i) => Math.abs(i.outstanding_amount - amount) < 1);
    if (byAmount) return byAmount;
  }
  return candidates[0];
}

async function handleIntent(
  callId: string,
  call: Call,
  customer: Customer,
  state: AgentState,
  clause: string
): Promise<string[]> {
  const replies: string[] = [];
  const intent = classifySegment(clause);
  const open = getInvoices(state.openInvoiceIds);

  const resolveAndConsume = (): Invoice | null => {
    const invoice = resolveInvoiceForClause(intent.amount, open);
    if (invoice) {
      state.openInvoiceIds = state.openInvoiceIds.filter((id) => id !== invoice.id);
      state.resolvedInvoiceIds.push(invoice.id);
    }
    return invoice;
  };

  switch (intent.type) {
    case "pay_link": {
      const invoice = resolveAndConsume();
      if (!invoice) {
        replies.push("Could you confirm which invoice you'd like the payment link for?");
        break;
      }
      const idk = `${callId}:${invoice.id}:link`;
      const link = createPaymentLink({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice.id,
        amount: invoice.outstanding_amount,
        idempotencyKey: idk,
      });
      await sendPaymentLinkEmail({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice.id,
        linkToken: link.token,
        amount: link.amount,
        idempotencyKey: `${idk}:email`,
      });
      state.actions.push({ label: "Payment link sent", detail: `Invoice ${invoice.invoice_number}, ${money(link.amount, invoice.currency)}` });
      replies.push(`I've emailed you a secure payment link for ${money(link.amount, invoice.currency)} against invoice ${invoice.invoice_number}.`);
      break;
    }
    case "partial_payment": {
      const invoice = resolveAndConsume();
      if (!invoice) {
        replies.push("Which invoice would you like to make a partial payment on?");
        break;
      }
      const amount = intent.amount && intent.amount < invoice.outstanding_amount ? intent.amount : Math.round(invoice.outstanding_amount / 2);
      const idk = `${callId}:${invoice.id}:partial-link`;
      const link = createPaymentLink({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice.id,
        amount,
        idempotencyKey: idk,
      });
      await sendPaymentLinkEmail({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice.id,
        linkToken: link.token,
        amount: link.amount,
        idempotencyKey: `${idk}:email`,
      });
      const remainder = invoice.outstanding_amount - amount;
      recordCommitment({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice.id,
        callId,
        amount: remainder,
        commitDate: new Date(now().getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        idempotencyKey: `${idk}:remainder-commit`,
      });
      state.actions.push({ label: "Partial payment link sent", detail: `Invoice ${invoice.invoice_number}, ${money(amount, invoice.currency)} now` });
      replies.push(`Sure — I've sent a link for ${money(amount, invoice.currency)} now, and noted the remaining ${money(remainder, invoice.currency)} for follow-up.`);
      break;
    }
    case "commit_later": {
      const invoice = resolveAndConsume();
      if (!invoice) {
        replies.push("Which invoice is that payment for, and how much?");
        break;
      }
      const commitDate = intent.date || new Date(now().getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
      const idk = `${callId}:${invoice.id}:commit`;
      recordCommitment({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice.id,
        callId,
        amount: invoice.outstanding_amount,
        commitDate,
        idempotencyKey: idk,
      });
      state.actions.push({ label: "Commitment recorded", detail: `Invoice ${invoice.invoice_number} by ${new Date(commitDate).toDateString()}` });
      replies.push(`Got it — I've recorded that invoice ${invoice.invoice_number} will be paid by ${new Date(commitDate).toDateString()}.`);
      break;
    }
    case "dispute": {
      const invoice = resolveAndConsume();
      createEscalation({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice?.id || null,
        callId,
        reason: "dispute",
        detail: clause,
      });
      state.actions.push({ label: "Dispute recorded", detail: invoice ? `Invoice ${invoice.invoice_number}` : "Unspecified invoice" });
      replies.push(`I understand — I've paused collection on ${invoice ? `invoice ${invoice.invoice_number}` : "that invoice"} and flagged it for our accounts team to review.`);
      break;
    }
    case "already_paid": {
      const invoice = resolveAndConsume();
      createEscalation({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice?.id || null,
        callId,
        reason: "already_paid_claim",
        detail: clause,
      });
      state.actions.push({ label: "Payment claim recorded", detail: invoice ? `Invoice ${invoice.invoice_number}` : "Unspecified invoice" });
      replies.push("Thanks for letting us know — I've paused follow-up on that invoice while our team verifies the payment.");
      break;
    }
    case "request_invoice_copy": {
      const invoice = resolveAndConsume() || open[0];
      if (invoice) {
        const result = await sendInvoiceCopy({
          businessId: call.business_id,
          customerId: customer.id,
          invoiceId: invoice.id,
          idempotencyKey: `${callId}:${invoice.id}:copy`,
        });
        replies.push(
          result.sent
            ? `I've emailed you a copy of invoice ${invoice.invoice_number}.`
            : "I don't have a copy on file, so I've raised a request with our team to send one."
        );
      } else {
        replies.push("I don't see an invoice to send a copy of — could you clarify which one?");
      }
      break;
    }
    case "request_callback": {
      const when = intent.date || new Date(now().getTime() + 24 * 60 * 60 * 1000).toISOString();
      const cb = scheduleCallback({
        businessId: call.business_id,
        customerId: customer.id,
        callId,
        requestedAt: when,
        idempotencyKey: `${callId}:callback`,
      });
      state.actions.push({ label: "Callback scheduled", detail: new Date(cb.requestedAt).toString() });
      replies.push(`No problem — I've scheduled a callback for ${new Date(cb.requestedAt).toDateString()}.`);
      break;
    }
    case "request_human_or_discount": {
      const invoice = open[0] || null;
      createEscalation({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: invoice?.id || null,
        callId,
        reason: "human_request",
        detail: clause,
      });
      replies.push("I can't approve a discount or waiver myself, but I've created a request for our accounts team to reach out.");
      break;
    }
    case "opt_out": {
      suppressCalls({ businessId: call.business_id, customerId: customer.id, reason: clause });
      createEscalation({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: null,
        callId,
        reason: "wrong_recipient",
        detail: clause,
      });
      state.phase = "closed";
      replies.push("Understood — I won't contact this number again, and I've flagged this for our team to review.");
      break;
    }
    default:
      break;
  }
  return replies;
}

export async function handleCustomerTurn(callId: string, customerText: string) {
  const call = getCall(callId);
  if (call.status !== "in_progress") throw new ToolError("call is not in progress");
  const customer = db.prepare("SELECT * FROM customer WHERE id = ?").get(call.customer_id) as Customer;
  const state = loadState(call);

  addTurn(callId, "customer", customerText);

  if (state.phase === "verifying") {
    const intent = classifySegment(customerText);
    if (intent.type === "deny" || /wrong (number|person)/i.test(customerText)) {
      suppressCalls({ businessId: call.business_id, customerId: customer.id, reason: "wrong recipient at verification" });
      createEscalation({
        businessId: call.business_id,
        customerId: customer.id,
        invoiceId: null,
        callId,
        reason: "wrong_recipient",
        detail: customerText,
      });
      state.phase = "closed";
      saveState(callId, state);
      const reply = "My apologies for the inconvenience — I won't contact this number again.";
      addTurn(callId, "agent", reply);
      endCall(callId, "wrong_recipient");
      return { reply, phase: state.phase, ended: true };
    }
    const reply = presentInvoices(callId, call, state);
    addTurn(callId, "agent", reply);
    const finalPhase = state.phase as AgentState["phase"];
    return { reply, phase: finalPhase, ended: (finalPhase as string) === "closed" };
  }

  const clauses = splitClauses(customerText);
  const allReplies: string[] = [];
  for (const clause of clauses) {
    const r = await handleIntent(callId, call, customer, state, clause);
    allReplies.push(...r);
  }

  if (allReplies.length === 0) {
    allReplies.push(
      "I want to make sure I log this correctly — could you clarify which invoice and what you'd like to do?"
    );
  }

  let ended = false;
  if (state.openInvoiceIds.length === 0) {
    allReplies.push("That covers everything on this call. Thank you, and have a good day.");
    state.phase = "closed";
    ended = true;
  }

  saveState(callId, state);
  const reply = allReplies.join(" ");
  addTurn(callId, "agent", reply, state.actions.slice(-clauses.length));

  if (ended) {
    endCall(callId, "resolved");
  }

  return { reply, phase: state.phase, ended, actions: state.actions };
}

export function endCall(callId: string, outcome: string) {
  const call = getCall(callId);
  const state = loadState(call);
  const summaryParts = state.actions.map((a) => `${a.label} (${a.detail})`);
  const summary = summaryParts.length > 0 ? summaryParts.join("; ") : "No actions recorded.";

  db.prepare(
    "UPDATE call SET status = 'completed', ended_at = ?, outcome = ?, summary = ? WHERE id = ?"
  ).run(nowIso(), outcome, summary, callId);

  logActivity(call.business_id, call.customer_id, null, "call", `Call completed: ${summary}`);

  // Attempt-limit escalation: count consecutive no-answer/failed outcomes for this customer.
  if (outcome === "no_answer") {
    const recent = db
      .prepare(
        "SELECT outcome FROM call WHERE customer_id = ? AND status = 'completed' ORDER BY created_at DESC LIMIT ?"
      )
      .all(call.customer_id, POLICY.escalateAfterAttempts) as { outcome: string }[];
    if (recent.length >= POLICY.escalateAfterAttempts && recent.every((r) => r.outcome === "no_answer")) {
      createEscalation({
        businessId: call.business_id,
        customerId: call.customer_id,
        invoiceId: null,
        callId,
        reason: "attempt_limit",
        detail: `${POLICY.escalateAfterAttempts} consecutive no-answer attempts`,
      });
    }
  }

  return { outcome, summary };
}
