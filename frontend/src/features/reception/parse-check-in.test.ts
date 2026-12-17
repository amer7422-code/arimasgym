import { describe, expect, it } from 'vitest';
import { parseCheckInInput } from './parse-check-in';

describe('parseCheckInInput', () => {
  it('parses a positive member number without accepting decimals or signs', () => {
    expect(parseCheckInInput('12345')).toEqual({ memberNo: 12345 });
    expect(parseCheckInInput(' 0007 ')).toEqual({ memberNo: 7 });
    expect(parseCheckInInput('0')).toBeNull();
    expect(parseCheckInInput('-7')).toBeNull();
    expect(parseCheckInInput('7.5')).toEqual({ qrToken: '7.5' });
  });

  it('accepts QR tokens containing a dot within the API length limit', () => {
    expect(parseCheckInInput('eyJhbGciOiJIUzI1NiJ9.payload.signature')).toEqual({
      qrToken: 'eyJhbGciOiJIUzI1NiJ9.payload.signature',
    });
    expect(parseCheckInInput('x'.repeat(401))).toBeNull();
  });

  it('reads an invited friend\'s pass code, also in lower case', () => {
    expect(parseCheckInInput('INV-ABCD2345')).toEqual({ inviteCode: 'INV-ABCD2345' });
    expect(parseCheckInInput(' inv-abcd2345 ')).toEqual({ inviteCode: 'INV-ABCD2345' });
    expect(parseCheckInInput('INV-ABCD234O')).toBeNull();
  });

  it('reads a staff attendance code as scanned, keeping its case', () => {
    expect(parseCheckInInput(' STF-eyJwIjoiYSJ9.Ab_c-9 ')).toEqual({ staffCode: 'STF-eyJwIjoiYSJ9.Ab_c-9' });
    expect(parseCheckInInput(`STF-${'a'.repeat(400)}.sig`)).toBeNull();
    expect(parseCheckInInput('STF-no-signature')).toBeNull();
  });

  it('rejects empty and malformed scanner input', () => {
    expect(parseCheckInInput('')).toBeNull();
    expect(parseCheckInInput('   ')).toBeNull();
    expect(parseCheckInInput('member-123')).toBeNull();
    expect(parseCheckInInput('1234567890')).toBeNull();
  });
});
