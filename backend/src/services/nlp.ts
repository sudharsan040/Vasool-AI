import { now } from "../db.js";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = [
  "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];

/** Extract the first rupee-style amount found in text, e.g. "₹10,000" or "10000" or "Rs 5,000". */
export function extractAmount(text: string): number | null {
  const match = text.match(/(?:₹|rs\.?|inr)?\s*([\d][\d,]*(?:\.\d+)?)/i);
  if (!match) return null;
  const n = Number(match[1].replace(/,/g, ""));
  return isNaN(n) ? null : n;
}

/** Extract every amount mentioned, in order of appearance. */
export function extractAllAmounts(text: string): number[] {
  const matches = [...text.matchAll(/(?:₹|rs\.?|inr)\s*([\d][\d,]*(?:\.\d+)?)/gi)];
  return matches
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => !isNaN(n));
}

/** Resolve a date mention ("today", "Wednesday", "30 Dec") to an ISO date, relative to the demo clock. */
export function extractDate(text: string): string | null {
  const lower = text.toLowerCase();
  const today = now();

  if (/\btoday\b/.test(lower)) return today.toISOString();
  if (/\btomorrow\b/.test(lower)) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString();
  }

  for (let i = 0; i < WEEKDAYS.length; i++) {
    if (lower.includes(WEEKDAYS[i])) {
      const d = new Date(today);
      const currentDay = d.getUTCDay();
      let delta = i - currentDay;
      if (delta <= 0) delta += 7;
      d.setUTCDate(d.getUTCDate() + delta);
      return d.toISOString();
    }
  }

  const dm = lower.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (dm) {
    const day = Number(dm[1]);
    const month = MONTHS.indexOf(dm[2]);
    const year = today.getUTCFullYear();
    const d = new Date(Date.UTC(year, month, day));
    if (d.getTime() < today.getTime()) d.setUTCFullYear(year + 1);
    return d.toISOString();
  }

  return null;
}

export interface Intent {
  type:
    | "pay_link"
    | "commit_later"
    | "partial_payment"
    | "dispute"
    | "already_paid"
    | "request_callback"
    | "request_invoice_copy"
    | "request_human_or_discount"
    | "opt_out"
    | "confirm"
    | "deny"
    | "unknown";
  amount: number | null;
  date: string | null;
}

/** Very small deterministic intent classifier for the demo conversation engine. */
export function classifySegment(text: string): Intent {
  const lower = text.toLowerCase();
  const amount = extractAmount(text);
  const date = extractDate(text);

  if (/\b(wrong number|not the right person|don't handle|do not handle|stop calling|opt out|remove me)\b/.test(lower)) {
    return { type: "opt_out", amount, date };
  }
  if (/\b(incorrect|wrong invoice|dispute|not valid|error in|mistake|never ordered|don't owe)\b/.test(lower)) {
    return { type: "dispute", amount, date };
  }
  if (/\b(already paid|i paid|we paid|payment was made|paid that)\b/.test(lower)) {
    return { type: "already_paid", amount, date };
  }
  if (/\b(discount|waiver|lower the amount|reduce|speak to (a |the )?(human|manager|someone))\b/.test(lower)) {
    return { type: "request_human_or_discount", amount, date };
  }
  if (/\b(invoice copy|send (me )?the invoice|copy of the invoice|resend invoice)\b/.test(lower)) {
    return { type: "request_invoice_copy", amount, date };
  }
  if (/\b(call (me )?back|callback|call later|call tomorrow)\b/.test(lower)) {
    return { type: "request_callback", amount, date };
  }
  if (/\b(partial|part payment|some of it|half)\b/.test(lower)) {
    return { type: "partial_payment", amount, date };
  }
  if (/\b(send (me )?(the )?link|pay now|pay today|link for)\b/.test(lower)) {
    return { type: "pay_link", amount, date };
  }
  if (date && /\b(pay|settle|clear|will pay|i'll pay|ill pay)\b/.test(lower)) {
    return { type: "commit_later", amount, date };
  }
  if (/\b(yes|yeah|speaking|that's me|this is|correct|confirmed)\b/.test(lower)) {
    return { type: "confirm", amount, date };
  }
  if (/\b(no|not me|wrong person)\b/.test(lower)) {
    return { type: "deny", amount, date };
  }
  return { type: "unknown", amount, date };
}

/** Split a longer customer utterance into independently classifiable clauses. */
export function splitClauses(text: string): string[] {
  return text
    .split(/[.;]|(?:\band\b)/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
