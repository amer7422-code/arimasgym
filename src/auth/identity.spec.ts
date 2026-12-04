import { normalizePhone, parseLoginIdentifier } from './identity';

describe('parseLoginIdentifier', () => {
  it('normalises an E.164 phone', () => {
    expect(parseLoginIdentifier(' +249 91-234 (5678) ')).toEqual({ kind: 'phone', phone: '+249912345678' });
  });

  it('lower-cases an email', () => {
    expect(parseLoginIdentifier('Owner@ArimasGym.com')).toEqual({ kind: 'email', email: 'owner@arimasgym.com' });
  });

  it('rejects local numbers without a country code and malformed emails', () => {
    expect(parseLoginIdentifier('0912345678')).toEqual({ kind: 'invalid' });
    expect(parseLoginIdentifier('owner@')).toEqual({ kind: 'invalid' });
    expect(normalizePhone('abc')).toBeNull();
  });
});
