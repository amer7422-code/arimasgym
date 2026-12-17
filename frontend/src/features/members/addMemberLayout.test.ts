import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, layoutIssues, layoutOf } from './addMemberLayout';
import { emptyMember, enrollmentBody, emptySubscription, emptyFollowUp, emptyHealth, stepOneProblems } from './enrollmentForm';

describe('MEM-ADD-005 add-member layout on the screen', () => {
  it('uses the defaults when the server sends no layout', () => {
    expect(layoutOf({})).toEqual(DEFAULT_LAYOUT);
    expect(layoutOf({ addMemberLayout: { fields: { ...DEFAULT_LAYOUT.fields, email: 'REQUIRED' } } }).fields.email).toBe('REQUIRED');
  });

  it('lists the required fields the owner chose, and the three-word name rule', () => {
    const layout = layoutOf({ addMemberLayout: { fields: { ...DEFAULT_LAYOUT.fields, email: 'REQUIRED', source: 'REQUIRED' }, rules: { threeWordName: true } } });
    const member = { fullName: 'عضو جديد', email: '', notes: '' };
    expect(layoutIssues(layout, member, null)).toEqual(['EMAIL_REQUIRED', 'THREE_WORD_NAME']);
    expect(layoutIssues(layout, { ...member, fullName: 'أحمد محمد علي', email: 'a@b.co' }, { sellerId: '', trainerId: '', source: '' })).toEqual(['SOURCE_REQUIRED']);
  });

  it('lets a member be saved without a phone only when the owner made it optional', () => {
    const member = { ...emptyMember, fullName: 'سارة' };
    expect(stepOneProblems(member, { requireGuardianForMinors: false }, '2026-12-17')).toContain('phone');
    expect(stepOneProblems(member, { requireGuardianForMinors: false }, '2026-12-17', { phoneRequired: false })).not.toContain('phone');
    expect(stepOneProblems({ ...member, email: 'nope' }, { requireGuardianForMinors: false }, '2026-12-17', { phoneRequired: false })).toContain('email');
    expect(stepOneProblems({ ...member, inviteCode: 'INV-1' }, { requireGuardianForMinors: false }, '2026-12-17', { phoneRequired: false })).toContain('inviteCode');
  });

  it('sends the email and the invite code, and no empty phone', () => {
    const form = {
      step: 2 as const, member: { ...emptyMember, fullName: 'سارة أحمد علي', email: ' sara@example.com ', inviteCode: 'inv-abcdefgh' },
      subscription: { ...emptySubscription('2026-12-17'), enabled: false }, overrideReason: '', followUp: emptyFollowUp('2026-12-17', null), health: { ...emptyHealth },
    };
    expect(enrollmentBody(form, 'b1', null).member).toEqual({ fullName: 'سارة أحمد علي', email: 'sara@example.com', inviteCode: 'INV-ABCDEFGH' });
  });
});
