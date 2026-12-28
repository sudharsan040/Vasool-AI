import { Router } from "express";
import { db, nowIso } from "../db.js";
import { logActivity } from "../services/activity.js";

export const escalationsRouter = Router();

escalationsRouter.get("/", (req, res) => {
  const business = db.prepare("SELECT * FROM business LIMIT 1").get() as { id: string } | undefined;
  if (!business) return res.json([]);
  const status = (req.query.status as string) || "open";
  const rows = db
    .prepare(
      `SELECT escalation.*, customer.display_name as customer_name, invoice.invoice_number
       FROM escalation
       JOIN customer ON escalation.customer_id = customer.id
       LEFT JOIN invoice ON escalation.invoice_id = invoice.id
       WHERE escalation.business_id = ? AND escalation.status = ?
       ORDER BY escalation.created_at DESC`
    )
    .all(business.id, status);
  res.json(rows);
});

escalationsRouter.post("/:id/resolve", (req, res) => {
  const { resolution, resume_collection, verified_paid } = req.body;
  const escalation = db.prepare("SELECT * FROM escalation WHERE id = ?").get(req.params.id) as
    | { id: string; invoice_id: string | null; business_id: string; customer_id: string; reason: string }
    | undefined;
  if (!escalation) return res.status(404).json({ error: "not found" });

  db.prepare("UPDATE escalation SET status = 'resolved', resolution = ?, resolved_at = ? WHERE id = ?").run(
    resolution || "resolved",
    nowIso(),
    req.params.id
  );

  if (escalation.invoice_id) {
    if (verified_paid) {
      db.prepare("UPDATE invoice SET financial_state = 'paid', operational_state = 'closed', outstanding_amount = 0, updated_at = ? WHERE id = ?").run(
        nowIso(),
        escalation.invoice_id
      );
    } else if (resume_collection) {
      db.prepare("UPDATE invoice SET operational_state = 'eligible', pause_reason = NULL, updated_at = ? WHERE id = ?").run(
        nowIso(),
        escalation.invoice_id
      );
    }
  }

  logActivity(escalation.business_id, escalation.customer_id, escalation.invoice_id, "resolution", `Escalation resolved: ${resolution || "resolved"}`);
  res.json(db.prepare("SELECT * FROM escalation WHERE id = ?").get(req.params.id));
});
