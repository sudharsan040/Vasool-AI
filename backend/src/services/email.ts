import nodemailer, { type Transporter } from "nodemailer";
import { nanoid } from "nanoid";
import { db, nowIso } from "../db.js";

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return transporter;
}

export interface SendEmailInput {
  businessId: string;
  customerId: string;
  invoiceId?: string | null;
  kind: "payment_link" | "invoice_copy" | "reminder";
  toEmail: string;
  subject: string;
  body: string;
  idempotencyKey: string;
}

/**
 * Sends (or, with no SMTP configured, records as "sent" in a local
 * demo-mode log) a transactional email. Always logs the attempt so the
 * UI can show delivery outcome, per PRD step 7.
 */
export async function sendEmail(input: SendEmailInput): Promise<{ status: "sent" | "failed"; id: string; demoMode: boolean }> {
  const existing = db
    .prepare("SELECT * FROM email_log WHERE idempotency_key = ?")
    .get(input.idempotencyKey) as { id: string; status: "sent" | "failed" } | undefined;
  if (existing) {
    return { status: existing.status, id: existing.id, demoMode: !getTransporter() };
  }

  const id = nanoid();
  const t = getTransporter();
  let status: "sent" | "failed" = "sent";
  let providerResponse = "demo-mode: no SMTP configured, email recorded only";

  if (t) {
    try {
      const info = await t.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: input.toEmail,
        subject: input.subject,
        text: input.body,
      });
      providerResponse = JSON.stringify(info);
    } catch (err: any) {
      status = "failed";
      providerResponse = String(err?.message || err);
    }
  }

  db.prepare(
    `INSERT INTO email_log (id, business_id, customer_id, invoice_id, kind, to_email, subject, body, status, provider_response, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.businessId,
    input.customerId,
    input.invoiceId || null,
    input.kind,
    input.toEmail,
    input.subject,
    input.body,
    status,
    providerResponse,
    input.idempotencyKey,
    nowIso()
  );

  return { status, id, demoMode: !t };
}
