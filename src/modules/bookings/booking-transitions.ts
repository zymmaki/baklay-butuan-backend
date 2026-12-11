import type { BookingStatus } from '../../generated/prisma/enums';

/** Which side of the booking the actor is on. */
export type BookingActor = 'client' | 'owner';

interface TransitionRule {
  from: BookingStatus;
  to: BookingStatus;
  actors: BookingActor[];
  /** Extra condition on booking_date compared with today (Asia/Manila). */
  date?: 'today_or_later' | 'today_or_earlier';
}

/**
 * SKILL.md section 7.5. Anything not listed is an invalid transition;
 * declined, cancelled and completed are terminal.
 */
export const BOOKING_TRANSITIONS: readonly TransitionRule[] = [
  {
    from: 'pending',
    to: 'confirmed',
    actors: ['owner'],
    date: 'today_or_later',
  },
  { from: 'pending', to: 'declined', actors: ['owner'] },
  { from: 'pending', to: 'cancelled', actors: ['client'] },
  {
    from: 'confirmed',
    to: 'cancelled',
    actors: ['client', 'owner'],
    date: 'today_or_later',
  },
  {
    from: 'confirmed',
    to: 'completed',
    actors: ['owner'],
    date: 'today_or_earlier',
  },
];

export type TransitionCheck =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'actor' | 'date'; message: string };

/**
 * Pure check, in this order: is the change in the table (409), is this side
 * allowed to make it (403), does the date condition hold (409).
 * Dates are 'YYYY-MM-DD' strings, which compare correctly as strings.
 */
export function checkBookingTransition(
  from: BookingStatus,
  to: BookingStatus,
  actor: BookingActor,
  booking_date: string,
  today: string,
): TransitionCheck {
  const rule = BOOKING_TRANSITIONS.find((r) => r.from === from && r.to === to);
  if (!rule)
    return {
      ok: false,
      reason: 'invalid',
      message: `Cannot change a ${from} booking to ${to}`,
    };
  if (!rule.actors.includes(actor))
    return {
      ok: false,
      reason: 'actor',
      message:
        actor === 'client'
          ? `Only the establishment can change a ${from} booking to ${to}`
          : `Only the client can change a ${from} booking to ${to}`,
    };
  if (rule.date === 'today_or_later' && booking_date < today)
    return {
      ok: false,
      reason: 'date',
      message: `Cannot change a ${from} booking to ${to} after its date has passed`,
    };
  if (rule.date === 'today_or_earlier' && booking_date > today)
    return {
      ok: false,
      reason: 'date',
      message: `Cannot change a ${from} booking to ${to} before its date`,
    };
  return { ok: true };
}
