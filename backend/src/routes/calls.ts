import { Router } from "express";
import { nanoid } from "nanoid";
import { db, nowIso } from "../db.js";
import { getCustomerEligibility, canInitiateCallForCustomer } from "../services/eligibility.js";
import { withinCallingHours } from "../services/policy.js";
import { startCall, handleCustomerTurn, endCall } from "../services/agent.js";
import { runSchedulerSweep, advanceTestClock, resetTestClock } from "../services/scheduler.js";
import { logActivity } from "../services/activity.js";

export const callsRouter = Router();

function requireBusiness(): { id: string } {
  const business = db.prepare("SELECT * FROM business LIMIT 1").get() as { id: string } | undefined;
  if (!business) throw Object.assign(new Error("no business configured yet"), { status: 400 });
  return business;
}

callsRouter.get("/", (_req, res) => {
  const business = requireBusiness();
  const calls = db
    .prepare(
      `SELECT call.*, customer.display_name as customer_name FROM call
       JOIN customer ON call.customer_id = customer.id
       WHERE call.business_id = ? ORDER BY call.created_at DESC`
    )
    .all(business.id);
  res.json(calls);
});

callsRouter.get("/:id", (req, res) => {
  const call = db.prepare("SELECT * FROM call WHERE id = ?").get(req.params.id);
  if (!call) return res.status(404).json({ error: "not found" });
  const turns = db.prepare("SELECT * FROM transcript_turn WHERE call_id = ? ORDER BY created_at ASC").all(req.params.id);
  const invoiceIds: string[] = JSON.parse((call as any).invoice_ids);
  const invoices = invoiceIds.length
    ? db.prepare(`SELECT * FROM invoice WHERE id IN (${invoiceIds.map(() => "?").join(",")})`).all(...invoiceIds)
    : [];
  res.json({ call, turns, invoices });
});

/** Manual initiation: business user selects a customer (and optionally specific invoices) and confirms. */
callsRouter.post("/initiate", (req, res) => {
  const business = requireBusiness();
  const { customer_id, invoice_ids, override_calling_hours } = req.body;
  if (!customer_id) return res.status(400).json({ error: "customer_id is required" });

  const gate = canInitiateCallForCustomer(customer_id);
  if (!gate.ok) return res.status(409).json({ error: gate.reason });

  const elig = getCustomerEligibility(customer_id);
  let chosenIds: string[];
  if (invoice_ids && Array.isArray(invoice_ids) && invoice_ids.length > 0) {
    const eligibleIds = new Set(elig.eligible.map((e) => e.invoice.id));
    const invalid = invoice_ids.filter((id: string) => !eligibleIds.has(id));
    if (invalid.length > 0) {
      return res.status(400).json({ error: "some selected invoices are not eligible for a call", invalid });
    }
    chosenIds = invoice_ids;
  } else {
    chosenIds = elig.eligible.map((e) => e.invoice.id);
  }

  if (chosenIds.length === 0) {
    return res.status(409).json({ error: "no eligible invoices to discuss for this customer" });
  }

  if (!override_calling_hours && !withinCallingHours(new Date())) {
    return res
      .status(409)
      .json({ error: "outside permitted calling hours (10am-5pm IST)", callingHoursBlock: true });
  }

  const priorAttempts = db.prepare("SELECT COUNT(*) as c FROM call WHERE customer_id = ?").get(customer_id) as {
    c: number;
  };
  const id = nanoid();
  db.prepare(
    `INSERT INTO call (id, business_id, customer_id, origin, status, scheduled_at, invoice_ids, attempt_number)
     VALUES (?, ?, ?, 'manual', 'queued', ?, ?, ?)`
  ).run(id, business.id, customer_id, nowIso(), JSON.stringify(chosenIds), priorAttempts.c + 1);

  logActivity(business.id, customer_id, null, "call", "Manual call initiated by business user");

  const opening = startCall(id);
  res.status(201).json({ callId: id, ...opening });
});

callsRouter.post("/:id/turn", async (req, res) => {
  const { text } = req.body;
  if (!text || typeof text !== "string") return res.status(400).json({ error: "text is required" });
  try {
    const result = await handleCustomerTurn(req.params.id, text);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

callsRouter.post("/:id/end", (req, res) => {
  const { outcome } = req.body;
  const result = endCall(req.params.id, outcome || "ended_manually");
  res.json(result);
});

/** Admin/demo controls. */
callsRouter.post("/scheduler/run", (_req, res) => {
  const business = requireBusiness();
  const result = runSchedulerSweep(business.id);
  res.json(result);
});

callsRouter.post("/clock/advance", (req, res) => {
  const days = Number(req.body?.days ?? 1);
  res.json(advanceTestClock(days));
});

callsRouter.post("/clock/reset", (_req, res) => {
  res.json(resetTestClock());
});
