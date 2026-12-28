import { Router } from "express";
import { nanoid } from "nanoid";
import { db, nowIso } from "../db.js";
import { getCustomerEligibility, canInitiateCallForCustomer } from "../services/eligibility.js";
import type { Customer } from "../types.js";

export const customersRouter = Router();

function requireBusinessId(req: any): string {
  const business = db.prepare("SELECT * FROM business LIMIT 1").get() as { id: string } | undefined;
  if (!business) throw Object.assign(new Error("no business configured yet"), { status: 400 });
  return business.id;
}

customersRouter.get("/", (req, res) => {
  const businessId = requireBusinessId(req);
  const customers = db.prepare("SELECT * FROM customer WHERE business_id = ? ORDER BY display_name").all(businessId) as Customer[];
  const withTotals = customers.map((c) => {
    const totals = db
      .prepare(
        "SELECT COALESCE(SUM(outstanding_amount),0) as total, COUNT(*) as count FROM invoice WHERE customer_id = ? AND financial_state != 'paid'"
      )
      .get(c.id) as { total: number; count: number };
    const elig = getCustomerEligibility(c.id);
    return { ...c, outstanding_total: totals.total, invoice_count: totals.count, eligible_total: elig.eligibleTotal, eligible_count: elig.eligible.length };
  });
  res.json(withTotals);
});

customersRouter.post("/", (req, res) => {
  const businessId = requireBusinessId(req);
  const { display_name, contact_name, phone, email, preferred_language, contact_verified, contact_consent } = req.body;
  if (!display_name) return res.status(400).json({ error: "display_name is required" });
  const id = nanoid();
  db.prepare(
    `INSERT INTO customer (id, business_id, display_name, contact_name, phone, email, preferred_language, contact_verified, contact_consent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    businessId,
    display_name,
    contact_name || null,
    phone || null,
    email || null,
    preferred_language || "en",
    contact_verified ? 1 : 0,
    contact_consent ? 1 : 0,
    nowIso()
  );
  res.status(201).json(db.prepare("SELECT * FROM customer WHERE id = ?").get(id));
});

customersRouter.get("/:id", (req, res) => {
  const customer = db.prepare("SELECT * FROM customer WHERE id = ?").get(req.params.id);
  if (!customer) return res.status(404).json({ error: "not found" });
  const invoices = db.prepare("SELECT * FROM invoice WHERE customer_id = ? ORDER BY due_date").all(req.params.id);
  const elig = getCustomerEligibility(req.params.id);
  const calls = db.prepare("SELECT * FROM call WHERE customer_id = ? ORDER BY created_at DESC").all(req.params.id);
  const commitments = db.prepare("SELECT * FROM commitment WHERE customer_id = ? ORDER BY created_at DESC").all(req.params.id);
  const activity = db.prepare("SELECT * FROM activity_log WHERE customer_id = ? ORDER BY created_at DESC").all(req.params.id);
  const escalations = db.prepare("SELECT * FROM escalation WHERE customer_id = ? ORDER BY created_at DESC").all(req.params.id);
  const callGate = canInitiateCallForCustomer(req.params.id);
  res.json({ customer, invoices, eligibility: elig, calls, commitments, activity, escalations, callGate });
});

customersRouter.patch("/:id", (req, res) => {
  const customer = db.prepare("SELECT * FROM customer WHERE id = ?").get(req.params.id) as Customer | undefined;
  if (!customer) return res.status(404).json({ error: "not found" });
  const fields = ["contact_name", "phone", "email", "preferred_language", "contact_verified", "contact_consent", "opted_out"];
  const updates: string[] = [];
  const values: any[] = [];
  for (const f of fields) {
    if (f in req.body) {
      updates.push(`${f} = ?`);
      values.push(req.body[f]);
    }
  }
  if (updates.length === 0) return res.json(customer);
  values.push(req.params.id);
  db.prepare(`UPDATE customer SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  res.json(db.prepare("SELECT * FROM customer WHERE id = ?").get(req.params.id));
});
