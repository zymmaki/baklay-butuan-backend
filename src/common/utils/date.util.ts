/**
 * The only place DATE / TIME columns are converted (SKILL.md section 4.6).
 *
 * Booking dates and times are Asia/Manila wall-clock values stored without a
 * zone. Prisma represents them as JS Dates pinned to UTC:
 *   DATE    '2026-12-05' ⇄ 2026-12-05T00:00:00.000Z
 *   TIME(0) '18:30'      ⇄ 1970-01-01T18:30:00.000Z
 * Calendar arithmetic works on 'YYYY-MM-DD' strings, which compare correctly
 * as plain strings.
 */

/** 'YYYY-MM-DD' (shape only; use isRealDate for the calendar check). */
export const DATE_YYYYMMDD = /^\d{4}-\d{2}-\d{2}$/;

/** 24-hour 'HH:mm', 00:00 to 23:59. */
export const TIME_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** True for an existing calendar date ('2026-02-30' is false). */
export function isRealDate(value: string): boolean {
  if (!DATE_YYYYMMDD.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** 'YYYY-MM-DD' → Date for a DATE column. */
export function toDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/** 'HH:mm' → Date for a TIME(0) column. */
export function toTimeOnly(value: string): Date {
  return new Date(`1970-01-01T${value}:00.000Z`);
}

/** DATE column → 'YYYY-MM-DD'. */
export function fromDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** TIME(0) column → 'HH:mm'. */
export function fromTimeOnly(d: Date): string {
  return d.toISOString().slice(11, 16);
}

/** Today's Asia/Manila calendar date as 'YYYY-MM-DD'. */
export function manilaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(
    now,
  );
}

/** 'YYYY-MM-DD' plus n calendar days (n may be negative). */
export function addDays(value: string, days: number): string {
  const d = toDateOnly(value);
  d.setUTCDate(d.getUTCDate() + days);
  return fromDateOnly(d);
}
