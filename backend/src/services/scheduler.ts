import { nanoid } from "nanoid";
import { db, getAppState, setAppState, now, nowIso } from "../db.js";
import { getCustomerEligibility, canInitiateCallForCustomer } from "./eligibility.js";
import { withinCallingHours } from "./policy.js";
import { logActivity } from "./activity.js";
import type { Customer } from "../types.js";

/**
 * Run an eligibility sweep: for every customer with eligible invoices and no
 * active call, queue an automated call. Honors calling hours.
 */
export function runSchedulerSweep(businessId: string) {
  const customers = db
    .prepare("SELECT * FROM customer WHERE business_id = ?")
    .all(businessId) as Customer[];

  const queued: string[] = [];
  const skipped: { customerId: string; reason: string }[] = [];

  for (const customer of customers) {
    const { eligible } = getCustomerEligibility(customer.id);
    if (eligible.length === 0) continue;

    const gate = canInitiateCallForCustomer(customer.id);
    if (!gate.ok) {
      skipped.push({ customerId: customer.id, reason: gate.reason! });
      continue;
    }

    if (!withinCallingHours(now())) {
      skipped.push({ customerId: customer.id, reason: "outside calling hours (10am-5pm IST)" });
      continue;
    }

    const id = nanoid();
    const invoiceIds = eligible.map((e) => e.invoice.id);
    const priorAttempts = db
      .prepare("SELECT COUNT(*) as c FROM call WHERE customer_id = ?")
      .get(customer.id) as { c: number };

    db.prepare(
      `INSERT INTO call (id, business_id, customer_id, origin, status, scheduled_at, invoice_ids, attempt_number)
       VALUES (?, ?, ?, 'automated', 'queued', ?, ?, ?)`
    ).run(id, businessId, customer.id, nowIso(), JSON.stringify(invoiceIds), priorAttempts.c + 1);

    logActivity(businessId, customer.id, null, "call", `Automated call queued (attempt ${priorAttempts.c + 1})`);
    queued.push(id);
  }

  return { queued, skipped };
}

export function advanceTestClock(days: number) {
  const current = Number(getAppState("clock_offset_ms") || "0");
  const next = current + days * 24 * 60 * 60 * 1000;
  setAppState("clock_offset_ms", String(next));
  return { clock_offset_ms: next, now: now().toISOString() };
}

export function resetTestClock() {
  setAppState("clock_offset_ms", "0");
  return { clock_offset_ms: 0, now: now().toISOString() };
}
