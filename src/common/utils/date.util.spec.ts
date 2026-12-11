import {
  addDays,
  DATE_YYYYMMDD,
  fromDateOnly,
  fromTimeOnly,
  isRealDate,
  manilaToday,
  TIME_HHMM,
  toDateOnly,
  toTimeOnly,
} from './date.util';

describe('date.util', () => {
  it('converts DATE values both ways', () => {
    expect(toDateOnly('2026-12-05')).toEqual(
      new Date('2026-12-05T00:00:00.000Z'),
    );
    expect(fromDateOnly(new Date('2026-12-05T00:00:00.000Z'))).toBe(
      '2026-12-05',
    );
  });

  it('converts TIME values both ways', () => {
    expect(toTimeOnly('18:30')).toEqual(new Date('1970-01-01T18:30:00.000Z'));
    expect(fromTimeOnly(new Date('1970-01-01T18:30:00.000Z'))).toBe('18:30');
  });

  it('isRealDate rejects impossible and badly formatted dates', () => {
    expect(isRealDate('2028-02-29')).toBe(true);
    expect(isRealDate('2026-02-29')).toBe(false);
    expect(isRealDate('2026-13-01')).toBe(false);
    expect(isRealDate('12/05/2026')).toBe(false);
  });

  it('DATE_YYYYMMDD and TIME_HHMM shapes', () => {
    expect(DATE_YYYYMMDD.test('2026-12-05')).toBe(true);
    expect(DATE_YYYYMMDD.test('12/05/2026')).toBe(false);
    for (const ok of ['00:00', '09:05', '23:59'])
      expect(TIME_HHMM.test(ok)).toBe(true);
    for (const bad of ['24:00', '9:05', '12:60', '18:30:00'])
      expect(TIME_HHMM.test(bad)).toBe(false);
  });

  it('manilaToday is the Asia/Manila calendar date (UTC+8)', () => {
    // 16:30 UTC on Dec 11 is 00:30 on Dec 12 in Manila.
    expect(manilaToday(new Date('2026-12-11T16:30:00.000Z'))).toBe(
      '2026-12-12',
    );
    expect(manilaToday(new Date('2026-12-11T15:59:00.000Z'))).toBe(
      '2026-12-11',
    );
  });

  it('addDays crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-11', 180)).toBe('2027-06-09');
  });
});
