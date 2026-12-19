import { describe, expect, it } from 'vitest';
import { email, matches, minLength, required, validateForm } from './validation';

type Values = { name: string; email: string; code: string };

describe('shared form validation', () => {
  const rules = {
    name: (value: unknown, values: Values) => required<Values>('Name is required')(value, values)
      ?? minLength<Values>(2, 'Enter at least two characters')(value, values),
    email: email<Values>('Enter a valid email'),
    code: matches<Values>(/^AR-\\d{4}$/i, 'Use the AR-0000 format'),
  };

  it('returns only errors for fields that fail their supplied rules', () => {
    expect(validateForm({ name: ' ', email: 'not-an-email', code: 'bad' }, rules)).toEqual({
      name: 'Name is required',
      email: 'Enter a valid email',
      code: 'Use the AR-0000 format',
    });
  });

  it('accepts valid values and leaves optional blank fields alone', () => {
    expect(validateForm({ name: 'Ali', email: '', code: 'AR-1234' }, rules)).toEqual({});
  });

  it('treats an unchecked required checkbox as missing', () => {
    type ConsentValues = { accepted: boolean };
    const consentRules = { accepted: required<ConsentValues>('Acceptance is required') };
    expect(validateForm({ accepted: false }, consentRules)).toEqual({ accepted: 'Acceptance is required' });
    expect(validateForm({ accepted: true }, consentRules)).toEqual({});
  });

  it('supports cross-field rules without embedding business policy', () => {
    const crossField = {
      code: (value: unknown, values: Values) => value === values.name ? 'Code must differ from name' : undefined,
    };
    expect(validateForm({ name: 'same', email: '', code: 'same' }, crossField)).toEqual({
      code: 'Code must differ from name',
    });
  });
});
