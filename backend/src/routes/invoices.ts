import { Router } from "express";
import multer from "multer";
import { nanoid } from "nanoid";
import { db, nowIso } from "../db.js";
import { logActivity } from "../services/activity.js";
import type { Customer, Invoice } from "../types.js";

export const invoicesRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function requireBusiness(): { id: string } {
  const business = db.prepare("SELECT * FROM business LIMIT 1").get() as { id: string } | undefined;
  if (!business) throw Object.assign(new Error("no business configured yet"), { status: 400 });
  return business;
}

function findOrCreateCustomer(businessId: string, row: Record<string, string>): { id: string; created: boolean } {
  const businessName = (row.customer_business_name || row.customer || row.business_name || "").trim();
  const phone = (row.customer_phone || row.phone || "").trim();
  const email = (row.customer_email || row.email || "").trim();
  if (!businessName) throw new Error("customer_business_name is required");

  const existing = db
    .prepare("SELECT * FROM customer WHERE business_id = ? AND display_name = ?")
    .get(businessId, businessName) as { id: string } | undefined;
  if (existing) return { id: existing.id, created: false };

  const id = nanoid();
  db.prepare(
    `INSERT INTO customer (id, business_id, display_name, contact_name, phone, email, preferred_language, contact_verified, contact_consent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    businessId,
    businessName,
    row.customer_contact_name || row.contact_name || null,
    phone || null,
    email || null,
    row.preferred_language || "en",
    0,
    0,
    nowIso()
  );
  return { id, created: true };
}

interface RowValidationResult {
  row: number;
  ok: boolean;
  errors: string[];
  data?: {
    customerBusinessName: string;
    invoiceNumber: string;
    invoiceDate: string | null;
    dueDate: string;
    originalAmount: number;
    outstandingAmount: number;
    currency: string;
    notes?: string;
  };
}

function validateRow(raw: Record<string, string>, rowIndex: number): RowValidationResult {
  const errors: string[] = [];
  const customerBusinessName = (raw.customer_business_name || raw.customer || raw.business_name || "").trim();
  const invoiceNumber = (raw.invoice_number || raw.invoice_no || "").trim();
  const dueDateRaw = (raw.due_date || "").trim();
  const originalAmountRaw = (raw.original_amount || raw.amount || "").trim();
  const outstandingAmountRaw = (raw.outstanding_amount || originalAmountRaw).trim();
  const invoiceDateRaw = (raw.invoice_date || "").trim();

  if (!customerBusinessName) errors.push("customer_business_name is required");
  if (!invoiceNumber) errors.push("invoice_number is required");

  const dueDate = dueDateRaw ? new Date(dueDateRaw) : null;
  if (!dueDateRaw || !dueDate || isNaN(dueDate.getTime())) errors.push("due_date is missing or invalid");

  let invoiceDate: Date | null = null;
  if (invoiceDateRaw) {
    invoiceDate = new Date(invoiceDateRaw);
    if (isNaN(invoiceDate.getTime())) errors.push("invoice_date is invalid");
  }

  const originalAmount = Number(originalAmountRaw);
  if (!originalAmountRaw || isNaN(originalAmount) || originalAmount <= 0) {
    errors.push("original_amount must be a positive number");
  }
  const outstandingAmount = Number(outstandingAmountRaw);
  if (!outstandingAmountRaw || isNaN(outstandingAmount) || outstandingAmount < 0) {
    errors.push("outstanding_amount must be zero or a positive number");
  }
  if (!isNaN(originalAmount) && !isNaN(outstandingAmount) && outstandingAmount > originalAmount) {
    errors.push("outstanding_amount cannot exceed original_amount");
  }

  const contactEmail = (raw.customer_email || raw.email || "").trim();
  const contactPhone = (raw.customer_phone || raw.phone || "").trim();
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    errors.push("customer_email is not a valid email format");
  }
  if (contactPhone && !/^\+?[0-9\s-]{7,15}$/.test(contactPhone)) {
    errors.push("customer_phone is not a valid phone format");
  }

  if (errors.length > 0) return { row: rowIndex, ok: false, errors };

  return {
    row: rowIndex,
    ok: true,
    errors: [],
    data: {
      customerBusinessName,
      invoiceNumber,
      invoiceDate: invoiceDate ? invoiceDate.toISOString() : null,
      dueDate: dueDate!.toISOString(),
      originalAmount,
      outstandingAmount,
      currency: (raw.currency || "INR").trim(),
      notes: raw.notes,
    },
  };
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h] = cells[i] ?? ""));
    return row;
  });
}

/** Preview + validate only; does not write anything. */
invoicesRouter.post("/import/preview", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "file is required" });
  const text = req.file.buffer.toString("utf-8");
  const rows = parseCsv(text);
  const business = requireBusiness();

  const results = rows.map((row, i) => {
    const validation = validateRow(row, i + 2); // +2: header row + 1-indexing
    if (validation.ok && validation.data) {
      const dup = db
        .prepare(
          `SELECT invoice.id FROM invoice JOIN customer ON invoice.customer_id = customer.id
           WHERE invoice.business_id = ? AND invoice.invoice_number = ? AND customer.display_name = ?`
        )
        .get(business.id, validation.data.invoiceNumber, validation.data.customerBusinessName);
      if (dup) {
        return { ...validation, ok: false, errors: [...validation.errors, "duplicate of an existing invoice; will be flagged for review"], duplicate: true };
      }
    }
    return { ...validation, duplicate: false };
  });

  res.json({ rows: results, validCount: results.filter((r) => r.ok).length, totalCount: results.length });
});

/** Commit: re-validates and writes rows that pass; skips/flags invalid or duplicate rows. */
invoicesRouter.post("/import/confirm", upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "file is required" });
  const text = req.file.buffer.toString("utf-8");
  const rows = parseCsv(text);
  const business = requireBusiness();

  const imported: string[] = [];
  const flagged: { row: number; reason: string }[] = [];
  const failed: { row: number; errors: string[] }[] = [];

  for (let i = 0; i < rows.length; i++) {
    const validation = validateRow(rows[i], i + 2);
    if (!validation.ok || !validation.data) {
      failed.push({ row: i + 2, errors: validation.errors });
      continue;
    }
    const d = validation.data;
    const existingInvoice = db
      .prepare(
        `SELECT invoice.id FROM invoice JOIN customer ON invoice.customer_id = customer.id
         WHERE invoice.business_id = ? AND invoice.invoice_number = ? AND customer.display_name = ?`
      )
      .get(business.id, d.invoiceNumber, d.customerBusinessName) as { id: string } | undefined;
    if (existingInvoice) {
      flagged.push({ row: i + 2, reason: `invoice ${d.invoiceNumber} already exists for ${d.customerBusinessName}; review before updating` });
      continue;
    }

    const { id: customerId } = findOrCreateCustomer(business.id, rows[i]);
    const id = nanoid();
    const financialState = d.outstandingAmount === 0 ? "paid" : d.outstandingAmount < d.originalAmount ? "partially_paid" : "unpaid";
    db.prepare(
      `INSERT INTO invoice (id, business_id, customer_id, invoice_number, invoice_date, due_date, original_amount, outstanding_amount, currency, notes, financial_state, operational_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'eligible', ?, ?)`
    ).run(
      id,
      business.id,
      customerId,
      d.invoiceNumber,
      d.invoiceDate,
      d.dueDate,
      d.originalAmount,
      d.outstandingAmount,
      d.currency,
      d.notes || null,
      financialState,
      nowIso(),
      nowIso()
    );
    logActivity(business.id, customerId, id, "import", `Invoice ${d.invoiceNumber} imported via CSV`);
    imported.push(id);
  }

  res.json({ importedCount: imported.length, flagged, failed });
});

invoicesRouter.get("/", (req, res) => {
  const business = requireBusiness();
  const search = (req.query.q as string) || "";
  const rows = db
    .prepare(
      `SELECT invoice.*, customer.display_name as customer_name FROM invoice
       JOIN customer ON invoice.customer_id = customer.id
       WHERE invoice.business_id = ?
       ${search ? "AND (invoice.invoice_number LIKE ? OR customer.display_name LIKE ?)" : ""}
       ORDER BY invoice.due_date ASC`
    )
    .all(...(search ? [business.id, `%${search}%`, `%${search}%`] : [business.id]));
  res.json(rows);
});

invoicesRouter.post("/", (req, res) => {
  const business = requireBusiness();
  const { customer_id, invoice_number, invoice_date, due_date, original_amount, outstanding_amount, currency, notes, file_reference } = req.body;
  if (!customer_id || !invoice_number || !due_date || original_amount == null) {
    return res.status(400).json({ error: "customer_id, invoice_number, due_date, original_amount are required" });
  }
  const outstanding = outstanding_amount != null ? Number(outstanding_amount) : Number(original_amount);
  if (Number(original_amount) <= 0) return res.status(400).json({ error: "original_amount must be positive" });
  if (outstanding < 0 || outstanding > Number(original_amount)) {
    return res.status(400).json({ error: "outstanding_amount cannot exceed original_amount" });
  }
  const dup = db
    .prepare("SELECT id FROM invoice WHERE business_id = ? AND invoice_number = ?")
    .get(business.id, invoice_number);
  if (dup) return res.status(409).json({ error: "an invoice with this number already exists" });

  const id = nanoid();
  const financialState = outstanding === 0 ? "paid" : outstanding < Number(original_amount) ? "partially_paid" : "unpaid";
  db.prepare(
    `INSERT INTO invoice (id, business_id, customer_id, invoice_number, invoice_date, due_date, original_amount, outstanding_amount, currency, notes, file_reference, financial_state, operational_state, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'eligible', ?, ?)`
  ).run(
    id,
    business.id,
    customer_id,
    invoice_number,
    invoice_date || null,
    due_date,
    Number(original_amount),
    outstanding,
    currency || "INR",
    notes || null,
    file_reference || null,
    financialState,
    nowIso(),
    nowIso()
  );
  logActivity(business.id, customer_id, id, "import", `Invoice ${invoice_number} added manually`);
  res.status(201).json(db.prepare("SELECT * FROM invoice WHERE id = ?").get(id));
});

invoicesRouter.get("/:id", (req, res) => {
  const invoice = db.prepare("SELECT * FROM invoice WHERE id = ?").get(req.params.id) as Invoice | undefined;
  if (!invoice) return res.status(404).json({ error: "not found" });
  const payments = db.prepare("SELECT * FROM payment WHERE invoice_id = ? ORDER BY created_at DESC").all(req.params.id);
  const commitments = db.prepare("SELECT * FROM commitment WHERE invoice_id = ? ORDER BY created_at DESC").all(req.params.id);
  const paymentLinks = db.prepare("SELECT * FROM payment_link WHERE invoice_id = ? ORDER BY created_at DESC").all(req.params.id);
  const escalations = db.prepare("SELECT * FROM escalation WHERE invoice_id = ? ORDER BY created_at DESC").all(req.params.id);
  res.json({ invoice, payments, commitments, paymentLinks, escalations });
});

invoicesRouter.patch("/:id", (req, res) => {
  const invoice = db.prepare("SELECT * FROM invoice WHERE id = ?").get(req.params.id) as Invoice | undefined;
  if (!invoice) return res.status(404).json({ error: "not found" });
  const fields = ["due_date", "notes", "file_reference", "outstanding_amount"];
  const updates: string[] = [];
  const values: any[] = [];
  for (const f of fields) {
    if (f in req.body) {
      updates.push(`${f} = ?`);
      values.push(req.body[f]);
    }
  }
  if (updates.length === 0) return res.json(invoice);
  updates.push("updated_at = ?");
  values.push(nowIso(), req.params.id);
  db.prepare(`UPDATE invoice SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  res.json(db.prepare("SELECT * FROM invoice WHERE id = ?").get(req.params.id));
});
