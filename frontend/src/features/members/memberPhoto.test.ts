import { describe, expect, it } from 'vitest';
import { draftData, emptyFollowUp, emptyHealth, emptyMember, emptySubscription, enrollmentBody, guardianNeeded, missingRequiredFields, withoutPrivateDetails, type EnrollmentForm } from './enrollmentForm';
import { fitWithin, isStorablePhoto, PHOTO_MAX_CHARS, sourceProblem } from './memberPhoto';

const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAAABJRU5ErkJggg==';
const TODAY = '2026-12-17';

function formWith(member: Partial<EnrollmentForm['member']>): EnrollmentForm {
  return {
    step: 1, member: { ...emptyMember, fullName: 'سارة', phone: '+249900000000', ...member }, subscription: { ...emptySubscription(TODAY), enabled: false },
    overrideReason: '', followUp: emptyFollowUp(TODAY, null), health: { ...emptyHealth },
  };
}

describe('MEM-ADD-004 member photo', () => {
  it('shrinks the longest side only, keeping the shape', () => {
    expect(fitWithin(1920, 1080, 480)).toEqual({ width: 480, height: 270 });
    expect(fitWithin(600, 1200, 480)).toEqual({ width: 240, height: 480 });
    expect(fitWithin(300, 200, 480)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(0, 200, 480)).toEqual({ width: 0, height: 0 });
  });

  it('accepts only small PNG, JPEG or WebP data URLs, like the server', () => {
    expect(isStorablePhoto(PHOTO)).toBe(true);
    expect(isStorablePhoto(PHOTO.replace('image/png', 'image/gif'))).toBe(false);
    expect(isStorablePhoto('https://example.com/a.png')).toBe(false);
    expect(isStorablePhoto(`data:image/jpeg;base64,${'A'.repeat(PHOTO_MAX_CHARS)}`)).toBe(false);
  });

  it('refuses a file that is not a picture or is larger than 10 MB', () => {
    expect(sourceProblem({ type: 'application/pdf', size: 10 })).toBe('notImage');
    expect(sourceProblem({ type: 'image/png', size: 11 * 1024 * 1024 })).toBe('tooLarge');
    expect(sourceProblem({ type: 'image/gif', size: 1024 })).toBeNull();
  });

  it('sends the photo with the member, keeps it for a retry, and leaves it out of drafts', () => {
    const form = formWith({ photo: PHOTO });
    expect((enrollmentBody(form, 'b1', null).member as Record<string, unknown>).photo).toBe(PHOTO);
    expect((enrollmentBody(formWith({}), 'b1', null).member as Record<string, unknown>).photo).toBeUndefined();
    expect(withoutPrivateDetails(form).member.photo).toBe(PHOTO);
    expect(draftData(form).member.photo).toBe('');
    expect(draftData(form).member.fullName).toBe('سارة');
  });
});

describe('MEM-ADD-004 required details and the guardian card', () => {
  it('lists only the details the settings require and that are missing', () => {
    const all = { requirePhoto: true, requireGender: true, requireBirthDate: true, requireEmergencyContact: true };
    expect(missingRequiredFields(emptyMember, all)).toEqual(['PHOTO_REQUIRED', 'GENDER_REQUIRED', 'BIRTH_DATE_REQUIRED', 'EMERGENCY_CONTACT_REQUIRED']);
    expect(missingRequiredFields(emptyMember, {})).toEqual([]);
    const complete = { ...emptyMember, photo: PHOTO, gender: 'FEMALE' as const, birthDate: '1990-01-01', emergencyContactName: 'الأم', emergencyContactPhone: '+249911111111' };
    expect(missingRequiredFields(complete, all)).toEqual([]);
    expect(missingRequiredFields({ ...complete, emergencyContactPhone: ' ' }, all)).toEqual(['EMERGENCY_CONTACT_REQUIRED']);
  });

  it('folds the guardian away unless the package or the minors rule asks for one', () => {
    const adult = { ...emptyMember, birthDate: '1990-01-01' };
    const minor = { ...emptyMember, birthDate: '2012-01-01' };
    expect(guardianNeeded(adult, { requireGuardianForMinors: true }, null, TODAY)).toEqual({ shown: false, required: false, reason: null });
    expect(guardianNeeded(adult, { requireGuardianForMinors: false }, { guardianRequired: true }, TODAY)).toEqual({ shown: true, required: true, reason: 'plan' });
    expect(guardianNeeded(minor, { requireGuardianForMinors: true }, null, TODAY)).toEqual({ shown: true, required: true, reason: 'minor' });
    expect(guardianNeeded(minor, { requireGuardianForMinors: false }, null, TODAY).required).toBe(false);
    expect(guardianNeeded({ ...adult, guardianName: 'الأب' }, { requireGuardianForMinors: false }, null, TODAY)).toEqual({ shown: true, required: false, reason: null });
  });
});
