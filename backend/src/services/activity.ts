import { nanoid } from "nanoid";
import { db } from "../db.js";

export function logActivity(
  businessId: string,
  customerId: string,
  invoiceId: string | null,
  kind: string,
  detail: string
) {
  db.prepare(
    `INSERT INTO activity_log (id, business_id, customer_id, invoice_id, kind, detail)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(nanoid(), businessId, customerId, invoiceId, kind, detail);
}
