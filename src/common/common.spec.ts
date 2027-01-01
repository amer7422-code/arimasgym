import { parseCsv } from './csv';
import { addDays, daysBetween, isDateString, localMidnightUtc, todayIn } from './dates';
import { fmt, moneyText, toMoney } from './money';
import { permissionsFor } from './permissions';

describe('dates', () => {
  it('validates calendar dates', () => {
    expect(isDateString('2026-02-28')).toBe(true);
    expect(isDateString('2026-02-30')).toBe(false);
    expect(isDateString('26-1-1')).toBe(false);
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(30);
  });

  it('computes today in the branch time zone, not UTC', () => {
    // 23:30 UTC on Dec 4 is already Dec 5 in Khartoum (UTC+2).
    expect(todayIn('Africa/Khartoum', new Date('2026-12-04T23:30:00Z'))).toBe('2026-12-05');
    expect(todayIn('UTC', new Date('2026-12-04T23:30:00Z'))).toBe('2026-12-04');
  });

  it('finds local midnight in UTC, including half-hour zones', () => {
    expect(localMidnightUtc('2026-12-05', 'Africa/Khartoum').toISOString()).toBe('2026-12-04T22:00:00.000Z');
    expect(localMidnightUtc('2026-12-05', 'Asia/Kolkata').toISOString()).toBe('2026-12-04T18:30:00.000Z');
    expect(localMidnightUtc('2026-12-05', 'UTC').toISOString()).toBe('2026-12-05T00:00:00.000Z');
  });
});

describe('money', () => {
  it('writes money inside a sentence as the screens do', () => {
    expect(moneyText(toMoney('950.5'))).toBe('950.50');
    expect(moneyText(toMoney('10000'))).toBe('10,000.00');
    expect(moneyText(toMoney('1234567.89'))).toBe('1,234,567.89');
    expect(moneyText(null)).toBe('0.00');
  });

  it('parses decimal strings exactly', () => {
    expect(fmt(toMoney('0.1').plus(toMoney('0.2')))).toBe('0.30');
    expect(() => toMoney('1.234')).toThrow();
    expect(() => toMoney('-5')).toThrow();
  });
});

describe('parseCsv', () => {
  it('handles quotes, commas, CRLF, BOM and blank lines', () => {
    const csv = '﻿Full_Name,phone,notes\r\n"Ali, Jr",+249911111111,"said ""hi"""\r\n\r\nSara,+249922222222,\n';
    expect(parseCsv(csv)).toEqual({
      headers: ['full_name', 'phone', 'notes'],
      rows: [
        { full_name: 'Ali, Jr', phone: '+249911111111', notes: 'said "hi"' },
        { full_name: 'Sara', phone: '+249922222222', notes: '' },
      ],
    });
  });

  it('rejects an unterminated quote', () => {
    expect(() => parseCsv('a\n"oops')).toThrow();
  });
});

describe('permissionsFor', () => {
  it('gives a kiosk member check-in and staff code scans only, and an owner everything', () => {
    expect([...permissionsFor(['KIOSK'])]).toEqual(['checkin.record', 'hr.attendance.scan']);
    expect(permissionsFor(['OWNER']).has('branch.manage')).toBe(true);
    expect(permissionsFor(['RECEPTIONIST']).has('discount.apply')).toBe(false);
    expect(permissionsFor(['RECEPTIONIST', 'ACCOUNTANT']).has('payment.refund')).toBe(true);
  });
});
