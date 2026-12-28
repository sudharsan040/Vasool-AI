import { Router } from "express";
import { nanoid } from "nanoid";
import { db, nowIso } from "../db.js";
import { logActivity } from "../services/activity.js";
import type { Invoice } from "../types.js";

export const paymentsRouter = Router();

/** Record a payment received outside the app (PRD step 8). */
paymentsRouter.post("/external", (req, res) => {
  const { invoice_id, amount, received_date, method, reference, idempotency_key } = req.body;
  if (!invoice_id || amount == null) return res.status(400).json({ error: "invoice_id and amount are required" });

  const invoice = db.prepare("SELECT * FROM invoice WHERE id = ?").get(invoice_id) as Invoice | undefined;
  if (!invoice) return res.status(404).json({ error: "invoice not found" });
  if (Number(amount) <= 0 || Number(amount) > invoice.outstanding_amount) {
    return res.status(400).json({ error: "amount must be positive and cannot exceed outstanding balance" });
  }

  const idk = idempotency_key || `external:${invoice_id}:${amount}:${received_date || nowIso()}`;
  const existing = db.prepare("SELECT * FROM payment WHERE idempotency_key = ?").get(idk);
  if (existing) return res.status(200).json(existing);

  const id = nanoid();
  db.prepare(
    `INSERT INTO payment (id, business_id, customer_id, invoice_id, amount, method, reference, received_date, recorded_by, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, 'external_manual', ?, ?, 'business_user', ?, ?)`
  ).run(id, invoice.business_id, invoice.customer_id, invoice_id, Number(amount), reference || null, received_date || nowIso(), idk, nowIso());

  const newOutstanding = Math.round((invoice.outstanding_amount - Number(amount)) * 100) / 100;
  const financialState = newOutstanding <= 0 ? "paid" : "partially_paid";
  const operationalState = newOutstanding <= 0 ? "closed" : invoice.operational_state;
  db.prepare(
    "UPDATE invoice SET outstanding_amount = ?, financial_state = ?, operational_state = ?, updated_at = ? WHERE id = ?"
  ).run(Math.max(newOutstanding, 0), financialState, operationalState, nowIso(), invoice_id);

  if (newOutstanding <= 0) {
    db.prepare("UPDATE payment_link SET status = 'invalidated' WHERE invoice_id = ? AND status = 'active'").run(invoice_id);
    db.prepare("UPDATE commitment SET status = 'fulfilled' WHERE invoice_id = ? AND status = 'active'").run(invoice_id);
    db.prepare(
      "UPDATE call SET status = 'cancelled' WHERE customer_id = ? AND status IN ('queued') AND invoice_ids LIKE ?"
    ).run(invoice.customer_id, `%${invoice_id}%`);
  }

  logActivity(invoice.business_id, invoice.customer_id, invoice_id, "payment", `External payment recorded: ${amount}`);
  res.status(201).json(db.prepare("SELECT * FROM payment WHERE id = ?").get(id));
});

paymentsRouter.get("/", (_req, res) => {
  const business = db.prepare("SELECT * FROM business LIMIT 1").get() as { id: string } | undefined;
  if (!business) return res.json([]);
  const rows = db
    .prepare(
      `SELECT payment.*, customer.display_name as customer_name, invoice.invoice_number
       FROM payment
       JOIN customer ON payment.customer_id = customer.id
       JOIN invoice ON payment.invoice_id = invoice.id
       WHERE payment.business_id = ? ORDER BY payment.created_at DESC`
    )
    .all(business.id);
  res.json(rows);
});
