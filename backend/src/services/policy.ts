/**
 * Fixed server-side demonstration defaults from PRD section 3.
 * Not finalized / not a claim of compliant production policy.
 */
export const POLICY = {
  firstFollowUpDaysAfterDue: 3,
  retryAfterDaysNoAnswer: 2,
  escalateAfterAttempts: 3,
  callingHours: { startHourIst: 10, endHourIst: 17 }, // 10 AM - 5 PM IST
  paymentLinkExpiryHours: 72,
};

/** Hour-of-day in IST for a given Date, without external tz libraries. */
export function istHour(date: Date): number {
  const utcMs = date.getTime();
  const istMs = utcMs + 5.5 * 60 * 60 * 1000;
  const istDate = new Date(istMs);
  return istDate.getUTCHours();
}

export function withinCallingHours(date: Date): boolean {
  const h = istHour(date);
  return h >= POLICY.callingHours.startHourIst && h < POLICY.callingHours.endHourIst;
}

export function daysBetween(a: Date, b: Date): number {
  const ms = a.getTime() - b.getTime();
  return Math.floor(ms / (1000 * 60 * 60 * 24));
}
