import { nanoid } from "nanoid";
import { db, nowIso } from "./db.js";

function run() {
  db.exec(
    "DELETE FROM activity_log; DELETE FROM escalation; DELETE FROM email_log; DELETE FROM payment; DELETE FROM payment_link; DELETE FROM callback; DELETE FROM commitment; DELETE FROM transcript_turn; DELETE FROM call; DELETE FROM invoice; DELETE FROM customer; DELETE FROM business; DELETE FROM app_state;"
  );

  const businessId = nanoid();
  db.prepare(
    `INSERT INTO business (id, name, collection_identity, test_contact_email, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(businessId, "Sri Lakshmi Packaging", "Sri Lakshmi Packaging", "accounts@srilakshmipackaging.example", nowIso());

  const customerId = nanoid();
  db.prepare(
    `INSERT INTO customer (id, business_id, display_name, contact_name, phone, email, preferred_language, contact_verified, contact_consent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`
  ).run(
    customerId,
    businessId,
    "Arun Enterprises",
    "Arun Kumar",
    "+91 98765 43210",
    "arun@example.com",
    "en",
    nowIso()
  );

  const secondCustomerId = nanoid();
  db.prepare(
    `INSERT INTO customer (id, business_id, display_name, contact_name, phone, email, preferred_language, contact_verified, contact_consent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`
  ).run(secondCustomerId, businessId, "Coastal Traders", "Meena Pillai", "+91 90000 11111", "meena@coastaltraders.example", "ta", nowIso());

  const today = new Date();
  const d = (daysAgo: number) => {
    const x = new Date(today);
    x.setUTCDate(x.getUTCDate() - daysAgo);
    return x.toISOString();
  };
  const dFuture = (daysAhead: number) => {
    const x = new Date(today);
    x.setUTCDate(x.getUTCDate() + daysAhead);
    return x.toISOString();
  };

  const invoices = [
    { num: "INV-001", due: d(13), original: 10000, outstanding: 10000, customer: customerId },
    { num: "INV-002", due: d(8), original: 15000, outstanding: 15000, customer: customerId },
    { num: "INV-003", due: d(4), original: 5000, outstanding: 5000, customer: customerId },
    { num: "INV-004", due: d(1), original: 8000, outstanding: 8000, customer: customerId },
    { num: "INV-005", due: dFuture(8), original: 12000, outstanding: 12000, customer: customerId },
    { num: "INV-101", due: d(20), original: 22000, outstanding: 22000, customer: secondCustomerId },
    { num: "INV-102", due: d(5), original: 6000, outstanding: 6000, customer: secondCustomerId },
  ];

  for (const inv of invoices) {
    db.prepare(
      `INSERT INTO invoice (id, business_id, customer_id, invoice_number, invoice_date, due_date, original_amount, outstanding_amount, currency, financial_state, operational_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'unpaid', 'eligible', ?, ?)`
    ).run(nanoid(), businessId, inv.customer, inv.num, inv.due, inv.due, inv.original, inv.outstanding, nowIso(), nowIso());
  }

  console.log("Seeded business:", businessId);
  console.log("Seeded customers:", customerId, secondCustomerId);
  console.log("Demo matches PRD section 3 example: INV-001..003 eligible (₹30,000), INV-004 not yet eligible, INV-005 not due.");
}

run();
