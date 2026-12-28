# Vasool AI — Hackathon MVP

A multilingual AI payment-collection assistant for SMBs that sell on credit or
issue invoices. This repo implements the MVP scope from
`Vasool_AI_Product_Requirements_and_MVP_Scope.docx`: invoice intake, eligibility
and scheduling, an AI collection-call agent with backend tools, email delivery,
simulated payment checkout, and a human review queue.

This is a build target for a Sarvam hackathon, not a claim of finished or
production-ready functionality. Telephony/Sarvam voice integration is **not**
wired up here (see "What's simulated" below) — the agent conversation engine
and every backend tool call it drives are real and fully working.

## Stack

- **Backend**: Node.js + Express + TypeScript, SQLite (`better-sqlite3`).
  No separate infra to stand up — the whole backend is one process with a
  file-based DB.
- **Frontend**: React + Vite + TypeScript + Tailwind CSS, React Router.
- **Email**: `nodemailer`. Without SMTP credentials configured, emails are
  logged to the `email_log` table in "demo mode" (status `sent`, with a note)
  so the UI and conversation flow behave identically either way.
- **Agent**: a deterministic (rule-based) conversation engine
  (`backend/src/services/agent.ts` + `nlp.ts`) that plays the role Sarvam's
  voice layer would occupy in production — see below.

## Deploying a shareable live link

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sudharsan040/Vasool-AI)

The repo includes a `render.yaml` blueprint that builds the frontend and
backend together and serves both from one Node process (the backend serves
the built frontend as static files and falls back to it for client-side
routes, so there's a single public URL).

1. Go to https://dashboard.render.com/blueprints and click **New Blueprint
   Instance**, then point it at this repo
   (`https://github.com/sudharsan040/Vasool-AI`, branch
   `claude/compassionate-clarke-8gi3k1` or whatever branch this merges into).
2. Render reads `render.yaml` and provisions a single free web service
   (`vasool-ai`). No environment variables are required to get a working demo.
3. On first boot, since there's no data yet, the app **auto-seeds** the PRD's
   worked example automatically — no shell access needed.
4. Render's free tier uses an ephemeral filesystem, so the SQLite data resets
   on every redeploy or restart (and re-seeds automatically) — fine for a
   hackathon demo, not for anything you need to persist.
5. The deployed URL is usually `https://vasool-ai.onrender.com`, but Render
   appends a random suffix if that name is taken elsewhere; check the
   service's actual URL in the Render dashboard. If it differs from
   `render.yaml`'s `APP_BASE_URL`, update that env var to match so emailed
   payment links point at the right domain (Render redeploys automatically
   on env var changes).
6. To send real emails from the hosted demo instead of demo-mode logging, add
   `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` as
   environment variables on the Render service.

## Running it locally

```bash
# Backend
cd backend
npm install
npm run seed      # loads the PRD's worked example (Sri Lakshmi Packaging / Arun Enterprises)
npm run dev        # http://localhost:4000

# Frontend (separate terminal)
cd frontend
npm install
npm run dev        # http://localhost:5173, proxies /api to :4000
```

Open `http://localhost:5173`. The seed data reproduces the PRD §3 worked
example exactly: Arun Enterprises has 5 invoices, of which INV-001..003
(₹30,000) are eligible for a call today, INV-004 is one day short, and
INV-005 isn't due yet.

To send real emails instead of demo-mode logging, copy `backend/.env.example`
to `backend/.env` and fill in SMTP credentials.

## Architecture

```
frontend (React)  →  backend REST API (Express)  →  SQLite
                                │
                      agent.ts (conversation engine)
                                │
                      tools.ts (validated backend actions)
```

- **Domain model** (`backend/src/schema.sql`): business, customer, invoice,
  call, transcript_turn, commitment, callback, payment_link, payment,
  email_log, escalation, activity_log. Invoice state is tracked on two
  independent axes per the PRD: `financial_state` (unpaid / partially_paid /
  paid) and `operational_state` (eligible / queued / committed /
  callback_scheduled / paused / closed).
- **Eligibility** (`services/eligibility.ts`): per-invoice, independent of
  other invoices on the same customer, per PRD §3. Fixed demo policy
  constants live in `services/policy.ts` (first follow-up 3 days overdue,
  retry after 2 days, escalate after 3 attempts, calling hours 10am–5pm IST).
- **Scheduler** (`services/scheduler.ts`): sweeps all customers, groups
  eligible invoices, and queues an automated call when none is already
  active and it's within calling hours. A **test clock** (`/calls/clock/advance`)
  lets the demo skip forward in time instead of waiting in real time.
  Eligibility also enforces the retry cooldown after a no-answer outcome
  (2 days by default) so the same invoice isn't immediately re-queued.
- **Multilingual replies** (`services/i18n.ts`): every agent line is
  templated in English, Hindi and Tamil and selected by the customer's
  `preferred_language`, per PRD §4's target MVP languages. In production
  these strings (or the underlying intent/slot data) would be handed to
  Sarvam's text-to-speech instead of rendered into a transcript.
- **Agent tools** (`services/tools.ts`): `createPaymentLink`,
  `recordCommitment`, `scheduleCallback`, `createEscalation`,
  `suppressCalls`, `sendInvoiceCopy`, each backed by idempotency keys and the
  ownership/balance/consent checks the PRD requires in §5 — the application,
  not the agent, is the source of truth.
- **Conversation engine** (`services/agent.ts` + `nlp.ts`): opens with
  identity verification, then presents the eligible invoices and total, then
  classifies each clause of the customer's free-text reply into an intent
  (pay now / partial / commit to a date / dispute / already paid / request
  callback / invoice copy / human or discount / opt-out) and resolves which
  invoice it refers to (by amount, then by order), invoking the matching
  tool(s). This mirrors the PRD §4 example conversation turn-for-turn.

## What's simulated vs. real

Per PRD §1 and §7, this MVP explicitly simulates two things and the rest is
real:

| Area | Status |
|---|---|
| Invoice/customer data, eligibility, scheduling, dashboard, Needs Attention queue | Real |
| Agent conversation logic + tool calls (payment links, commitments, callbacks, escalations) | Real |
| Email delivery | Real (via SMTP if configured), demo-mode log otherwise |
| Simulated checkout / payment links | Real app logic; **no real money, card, UPI or OTP details are ever collected** |
| **Voice** (Sarvam STT/TTS, telephony) | **Not implemented.** The call screen is a text chat against the same agent/tool backend a voice call would use — this is the PRD's "approved live browser voice demo" fallback, in text form. Swapping in Sarvam means routing recognized speech into `POST /api/calls/:id/turn` and speaking `reply` back out; no other backend change is required. |

## Demo script (maps to PRD §8 acceptance scenarios)

1. **Dashboard** → shows totals for the seeded business.
2. **Invoices** → see Arun Enterprises' 5 invoices; try the CSV upload
   preview/validate flow (sample columns are documented on the page).
3. **Customer detail** (Arun Enterprises) → eligibility table shows INV-001..003
   eligible (₹30,000 total), INV-004/005 not eligible, matching the PRD table
   exactly. Click **Call about all eligible invoices**.
4. **Call screen** → reply as the customer:
   - `Yes, speaking.` (verifies identity)
   - `Send me the link for ₹10,000 today. I'll pay the ₹15,000 on Wednesday. The ₹5,000 invoice is incorrect.`
   - Produces three distinct outcomes in one call: a payment link emailed,
     a commitment recorded, and a dispute opened — exactly the PRD's example.
5. **Needs Attention** → see the dispute; resolve or resume collection.
6. **Invoice detail** (INV-001) → open the demo checkout link and complete
   the simulated payment; balance zeroes out and the dashboard updates.
7. **Invoice detail** (any other invoice) → record a manual **external
   payment** to exercise step 8's "payment outside the app" path.
8. **Dashboard → Demo controls** → **Run scheduler check now** to queue
   automated calls for any customer with eligible invoices and no active
   call; **Advance clock** to move commitments/callbacks forward without
   waiting in real time.

## Decisions to confirm before further development (PRD §8)

These are called out in the PRD as open and are **not** resolved by this
build — they're implementation decisions for the team, not engineering
unknowns:

- Exact Sarvam call provisioning and supported voice/action interfaces; which
  of Tamil/Hindi/English are confirmed working for the hackathon.
- Email provider and verified sending domain for production use (demo mode
  here needs none).
- Whether invoice attachments/PDFs will be available to email as copies.
- Final technology stack, hosting, and authentication approach for anything
  beyond this single-business demo.
- Whether a live browser voice demo (vs. text chat, as implemented here) is
  wanted as the telephony fallback if phone provisioning is blocked.
- The fixed policy thresholds in `services/policy.ts` (3-day first follow-up,
  2-day retry, 3-attempt escalation, 10am–5pm IST calling hours) are demo
  defaults per the PRD and need team validation, not a claim of compliant
  production policy.

## Known MVP limits (by design, per PRD §8)

No accounting integrations, no multi-tenant admin, no custom rules/workflow
builder, no real payment gateway/SMS/WhatsApp, no live call transfer or
approval hierarchy. See the PRD's MVP boundaries table for the full list.
