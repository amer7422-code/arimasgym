import { MembershipPolicyKind } from '@prisma/client';
import { validateMembershipPolicyDefinition } from './membership-policy-definition';

describe('membership policy definition schema v1', () => {
  it('accepts descriptive localized content and terms clauses', () => {
    expect(validateMembershipPolicyDefinition(MembershipPolicyKind.TERMS_AND_CONDITIONS, {
      title: 'Gym terms',
      localizedContent: { ar: 'الشروط', en: 'Terms' },
      clauses: [{ key: 'payment', title: 'Payment', body: 'Fees are due before activation.', requiredAcknowledgement: true }],
      tags: ['member', 'terms'],
    })).toEqual({
      title: 'Gym terms',
      localizedContent: { ar: 'الشروط', en: 'Terms' },
      clauses: [{ key: 'payment', title: 'Payment', body: 'Fees are due before activation.', requiredAcknowledgement: true }],
      tags: ['member', 'terms'],
    });
  });

  it('rejects unknown fields and executable rule expressions', () => {
    expect(() => validateMembershipPolicyDefinition(MembershipPolicyKind.ELIGIBILITY, {
      title: 'Eligibility', expression: 'return true',
    })).toThrow('unsupported fields');
  });

  it('rejects clauses on non-terms policy types', () => {
    expect(() => validateMembershipPolicyDefinition(MembershipPolicyKind.RESTRICTIONS, {
      title: 'Restrictions', clauses: [],
    })).toThrow('only for TERMS_AND_CONDITIONS');
  });

  it('rejects duplicate clause keys and malformed localization', () => {
    expect(() => validateMembershipPolicyDefinition(MembershipPolicyKind.TERMS_AND_CONDITIONS, {
      title: 'Terms', clauses: [
        { key: 'same', title: 'One', body: 'One' },
        { key: 'same', title: 'Two', body: 'Two' },
      ],
    })).toThrow('unique');
    expect(() => validateMembershipPolicyDefinition(MembershipPolicyKind.ELIGIBILITY, {
      title: 'Eligibility', localizedContent: { fr: 'Not allow-listed' },
    })).toThrow('unsupported fields');
  });
});
