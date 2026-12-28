import { Router } from "express";
import { nanoid } from "nanoid";
import { db, nowIso } from "../db.js";
import { logActivity } from "../services/activity.js";
import type { Invoice } from "../types.js";

export const checkoutRouter = Router();

/** Public (token-based) view of a demo payment link — no auth, just the opaque token. */
checkoutRouter.get("/:token", (req, res) => {
  const link = db.prepare("SELECT * FROM payment_link WHERE token = ?").get(req.params.token) as
    | { id: string; invoice_id: string; amount: number; status: string; expires_at: string }
    | undefined;
  if (!link) return res.status(404).json({ error: "payment link not found" });

  const invoice = db.prepare("SELECT * FROM invoice WHERE id = ?").get(link.invoice_id) as Invoice | undefined;
  const customer = db.prepare("SELECT * FROM customer WHERE id = ?").get(invoice?.customer_id);
  const business = db.prepare("SELECT * FROM business WHERE id = ?").get(invoice?.business_id);

  let status = link.status;
  if (status === "active" && new Date(link.expires_at).getTime() < Date.now()) {
    db.prepare("UPDATE payment_link SET status = 'expired' WHERE id = ?").run(link.id);
    status = "expired";
  }

  res.json({
    status,
    amount: link.amount,
    currency: invoice?.currency || "INR",
    invoiceNumber: invoice?.invoice_number,
    customerName: (customer as any)?.display_name,
    creditorName: (business as any)?.collection_identity,
    expiresAt: link.expires_at,
  });
});

/** Simulated checkout — no real money, card details, UPI credentials, OTPs or passwords collected. */
checkoutRouter.post("/:token/pay", (req, res) => {
  const link = db.prepare("SELECT * FROM payment_link WHERE token = ?").get(req.params.token) as
    | { id: string; business_id: string; customer_id: string; invoice_id: string; amount: number; status: string; expires_at: string }
    | undefined;
  if (!link) return res.status(404).json({ error: "payment link not found" });
  if (link.status === "paid") return res.status(409).json({ error: "this link has already been used" });
  if (link.status !== "active" || new Date(link.expires_at).getTime() < Date.now()) {
    return res.status(409).json({ error: "this payment link is no longer valid" });
  }

  const invoice = db.prepare("SELECT * FROM invoice WHERE id = ?").get(link.invoice_id) as Invoice;
  const idk = `checkout:${link.id}`;
  const existing = db.prepare("SELECT * FROM payment WHERE idempotency_key = ?").get(idk);
  if (existing) return res.json({ ok: true, alreadyProcessed: true });

  const paymentId = nanoid();
  db.prepare(
    `INSERT INTO payment (id, business_id, customer_id, invoice_id, payment_link_id, amount, method, received_date, recorded_by, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'simulated_checkout', ?, 'agent', ?, ?)`
  ).run(paymentId, link.business_id, link.customer_id, link.invoice_id, link.id, link.amount, nowIso(), idk, nowIso());

  db.prepare("UPDATE payment_link SET status = 'paid' WHERE id = ?").run(link.id);

  const newOutstanding = Math.round((invoice.outstanding_amount - link.amount) * 100) / 100;
  const financialState = newOutstanding <= 0 ? "paid" : "partially_paid";
  const operationalState = newOutstanding <= 0 ? "closed" : invoice.operational_state;
  db.prepare(
    "UPDATE invoice SET outstanding_amount = ?, financial_state = ?, operational_state = ?, updated_at = ? WHERE id = ?"
  ).run(Math.max(newOutstanding, 0), financialState, operationalState, nowIso(), link.invoice_id);

  if (newOutstanding <= 0) {
    db.prepare("UPDATE commitment SET status = 'fulfilled' WHERE invoice_id = ? AND status = 'active'").run(link.invoice_id);
  }

  logActivity(link.business_id, link.customer_id, link.invoice_id, "payment", `Simulated checkout completed: ${link.amount}`);
  res.json({ ok: true, alreadyProcessed: false, newOutstanding: Math.max(newOutstanding, 0) });
});
