import type { BookingStatus } from '../../generated/prisma/enums';
import {
  type BookingActor,
  checkBookingTransition,
} from './booking-transitions';

const TODAY = '2026-12-11';
const PAST = '2026-12-10';
const FUTURE = '2026-12-12';

const STATUSES: BookingStatus[] = [
  'pending',
  'confirmed',
  'declined',
  'cancelled',
  'completed',
];
const TARGETS: BookingStatus[] = [
  'confirmed',
  'declined',
  'cancelled',
  'completed',
];
const ACTORS: BookingActor[] = ['client', 'owner'];

/**
 * Expected outcome for every (from, to, actor, date) per SKILL.md section 7.5,
 * written out independently of BOOKING_TRANSITIONS.
 */
function expected(
  from: BookingStatus,
  to: BookingStatus,
  actor: BookingActor,
  date: string,
): 'ok' | 'invalid' | 'actor' | 'date' {
  const key = `${from}->${to}`;
  switch (key) {
    case 'pending->confirmed':
      if (actor !== 'owner') return 'actor';
      return date >= TODAY ? 'ok' : 'date';
    case 'pending->declined':
      return actor === 'owner' ? 'ok' : 'actor';
    case 'pending->cancelled':
      return actor === 'client' ? 'ok' : 'actor';
    case 'confirmed->cancelled':
      return date >= TODAY ? 'ok' : 'date';
    case 'confirmed->completed':
      if (actor !== 'owner') return 'actor';
      return date <= TODAY ? 'ok' : 'date';
    default:
      return 'invalid';
  }
}

describe('checkBookingTransition (full table)', () => {
  const cases: [BookingStatus, BookingStatus, BookingActor, string][] = [];
  for (const from of STATUSES)
    for (const to of TARGETS)
      for (const actor of ACTORS)
        for (const date of [PAST, TODAY, FUTURE])
          cases.push([from, to, actor, date]);

  it.each(cases)('%s → %s by %s on %s', (from, to, actor, date) => {
    const result = checkBookingTransition(from, to, actor, date, TODAY);
    const want = expected(from, to, actor, date);
    if (want === 'ok') expect(result).toEqual({ ok: true });
    else expect(result).toMatchObject({ ok: false, reason: want });
  });
});

describe('checkBookingTransition (messages and precedence)', () => {
  it('invalid transition message names both statuses (V30)', () => {
    expect(
      checkBookingTransition('cancelled', 'confirmed', 'owner', FUTURE, TODAY),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      message: 'Cannot change a cancelled booking to confirmed',
    });
  });

  it('a client confirming is the wrong actor (V31)', () => {
    expect(
      checkBookingTransition('pending', 'confirmed', 'client', FUTURE, TODAY),
    ).toMatchObject({ ok: false, reason: 'actor' });
  });

  it('an invalid transition wins over a wrong actor', () => {
    expect(
      checkBookingTransition('completed', 'confirmed', 'client', PAST, TODAY),
    ).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('a wrong actor wins over the date rule', () => {
    expect(
      checkBookingTransition('confirmed', 'completed', 'client', FUTURE, TODAY),
    ).toMatchObject({ ok: false, reason: 'actor' });
  });

  it('the same status is not a transition', () => {
    expect(
      checkBookingTransition('confirmed', 'confirmed', 'owner', TODAY, TODAY),
    ).toMatchObject({ ok: false, reason: 'invalid' });
  });
});
