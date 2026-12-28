import { Router } from "express";
import { db, nowIso } from "../db.js";

export const dashboardRouter = Router();

dashboardRouter.get("/", (_req, res) => {
  const business = db.prepare("SELECT * FROM business LIMIT 1").get() as { id: string } | undefined;
  if (!business) return res.json({ configured: false });

  const totals = db
    .prepare(
      "SELECT COALESCE(SUM(outstanding_amount),0) as total_outstanding FROM invoice WHERE business_id = ? AND financial_state != 'paid'"
    )
    .get(business.id) as { total_outstanding: number };

  const overdue = db
    .prepare(
      `SELECT COALESCE(SUM(outstanding_amount),0) as overdue_total, COUNT(*) as overdue_count FROM invoice
       WHERE business_id = ? AND financial_state != 'paid' AND due_date < ?`
    )
    .get(business.id, nowIso()) as { overdue_total: number; overdue_count: number };

  const followUps = db
    .prepare(
      "SELECT COUNT(*) as c FROM invoice WHERE business_id = ? AND operational_state IN ('eligible','queued')"
    )
    .get(business.id) as { c: number };

  const commitments = db
    .prepare("SELECT COUNT(*) as c, COALESCE(SUM(amount),0) as total FROM commitment WHERE business_id = ? AND status = 'active'")
    .get(business.id) as { c: number; total: number };

  const paymentsReceived = db
    .prepare("SELECT COUNT(*) as c, COALESCE(SUM(amount),0) as total FROM payment WHERE business_id = ?")
    .get(business.id) as { c: number; total: number };

  const needsAttention = db
    .prepare("SELECT COUNT(*) as c FROM escalation WHERE business_id = ? AND status = 'open'")
    .get(business.id) as { c: number };

  const customersFollowUp = db
    .prepare(
      `SELECT COUNT(DISTINCT customer_id) as c FROM invoice
       WHERE business_id = ? AND operational_state IN ('eligible','queued') AND financial_state != 'paid'`
    )
    .get(business.id) as { c: number };

  res.json({
    configured: true,
    business,
    totalOutstanding: totals.total_outstanding,
    overdueBalance: overdue.overdue_total,
    overdueInvoiceCount: overdue.overdue_count,
    invoicesNeedingFollowUp: followUps.c,
    customersNeedingFollowUp: customersFollowUp.c,
    activeCommitments: commitments.c,
    activeCommitmentsTotal: commitments.total,
    paymentsReceivedCount: paymentsReceived.c,
    paymentsReceivedTotal: paymentsReceived.total,
    needsAttentionCount: needsAttention.c,
  });
});
