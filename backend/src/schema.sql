-- Vasool AI MVP schema
-- Single demo business for MVP (no multi-tenant admin module per PRD).

CREATE TABLE IF NOT EXISTS business (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  collection_identity TEXT NOT NULL, -- name the AI introduces itself on behalf of
  test_contact_email TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customer (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  display_name TEXT NOT NULL,         -- business name of the debtor
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  preferred_language TEXT DEFAULT 'en', -- en | hi | ta
  contact_verified INTEGER NOT NULL DEFAULT 0,
  contact_consent INTEGER NOT NULL DEFAULT 0, -- agreed to receive calls/emails
  opted_out INTEGER NOT NULL DEFAULT 0,
  suppressed_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS invoice (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  invoice_number TEXT NOT NULL,       -- unique within business
  invoice_date TEXT,
  due_date TEXT NOT NULL,
  original_amount REAL NOT NULL,
  outstanding_amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  notes TEXT,
  file_reference TEXT,
  -- financial_state: unpaid | partially_paid | paid
  financial_state TEXT NOT NULL DEFAULT 'unpaid',
  -- operational_state: eligible | queued | committed | callback_scheduled | paused | closed
  operational_state TEXT NOT NULL DEFAULT 'eligible',
  pause_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(business_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS call (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  origin TEXT NOT NULL,              -- manual | automated
  status TEXT NOT NULL DEFAULT 'queued', -- queued | in_progress | completed | failed | cancelled
  scheduled_at TEXT NOT NULL DEFAULT (datetime('now')),
  started_at TEXT,
  ended_at TEXT,
  invoice_ids TEXT NOT NULL,         -- JSON array of invoice ids discussed
  summary TEXT,
  outcome TEXT,                      -- short machine outcome tag
  attempt_number INTEGER NOT NULL DEFAULT 1,
  state_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transcript_turn (
  id TEXT PRIMARY KEY,
  call_id TEXT NOT NULL REFERENCES call(id),
  speaker TEXT NOT NULL,             -- agent | customer | system
  text TEXT NOT NULL,
  tool_calls TEXT,                   -- JSON, if agent invoked tools this turn
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS commitment (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  invoice_id TEXT NOT NULL REFERENCES invoice(id),
  call_id TEXT REFERENCES call(id),
  amount REAL NOT NULL,
  commit_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active | fulfilled | broken | cancelled
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS callback (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  call_id TEXT REFERENCES call(id),
  requested_at TEXT NOT NULL,        -- requested callback datetime
  status TEXT NOT NULL DEFAULT 'scheduled', -- scheduled | completed | rescheduled | cancelled
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_link (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  invoice_id TEXT NOT NULL REFERENCES invoice(id),
  token TEXT NOT NULL UNIQUE,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active | paid | expired | invalidated
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT
);

CREATE TABLE IF NOT EXISTS payment (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  invoice_id TEXT NOT NULL REFERENCES invoice(id),
  payment_link_id TEXT REFERENCES payment_link(id),
  amount REAL NOT NULL,
  method TEXT NOT NULL,              -- simulated_checkout | external_manual
  reference TEXT,
  received_date TEXT NOT NULL DEFAULT (datetime('now')),
  recorded_by TEXT,                  -- 'agent' | business user identifier
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS email_log (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  invoice_id TEXT REFERENCES invoice(id),
  kind TEXT NOT NULL,                -- payment_link | invoice_copy | reminder
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | sent | failed
  provider_response TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS escalation (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  invoice_id TEXT REFERENCES invoice(id),
  call_id TEXT REFERENCES call(id),
  reason TEXT NOT NULL,              -- dispute | already_paid_claim | human_request | discount_request | attempt_limit | wrong_recipient | other
  detail TEXT,
  status TEXT NOT NULL DEFAULT 'open', -- open | resolved
  resolution TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES business(id),
  customer_id TEXT NOT NULL REFERENCES customer(id),
  invoice_id TEXT,
  kind TEXT NOT NULL,                -- import | call | email | commitment | payment | escalation | resolution
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- test clock: lets the demo "advance time" without waiting in real time
CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoice_customer ON invoice(customer_id);
CREATE INDEX IF NOT EXISTS idx_call_customer ON call(customer_id);
CREATE INDEX IF NOT EXISTS idx_commitment_invoice ON commitment(invoice_id);
CREATE INDEX IF NOT EXISTS idx_escalation_status ON escalation(status);
