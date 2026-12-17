import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Gender, Prisma } from '@prisma/client';
import { ageOn } from '../subscriptions/sale-rules';

// MEM-ADD-001: the registration rules from the subscription settings and the plan.
// A rule marked `overridable` may be passed by a holder of member.identity.override who writes a reason
// (owner decision in the spec: the senior user may add personal training without a gym membership and skip
// the birth-date check for that subscription only). The plan's own age and gender rules are never overridden.

export type EligibilityCode =
  | 'IDENTITY_REQUIRED'
  | 'HEALTH_PROFILE_REQUIRED'
  | 'GUARDIAN_REQUIRED'
  | 'GUARDIAN_BIRTH_DATE_REQUIRED'
  | 'PLAN_GENDER_REQUIRED'
  | 'PLAN_GENDER'
  | 'PLAN_BIRTH_DATE_REQUIRED'
  | 'PLAN_AGE'
  | 'PT_BIRTH_DATE_REQUIRED'
  | 'PT_MIN_AGE'
  | 'PT_GYM_MEMBERSHIP_REQUIRED'
  | 'PLAN_GUARDIAN_REQUIRED'
  | 'PHOTO_REQUIRED'
  | 'GENDER_REQUIRED'
  | 'BIRTH_DATE_REQUIRED'
  | 'EMERGENCY_CONTACT_REQUIRED'
  // MEM-ADD-005: fields the owner made required on the add-member screen, and the three-word name rule.
  | 'EMAIL_REQUIRED'
  | 'NOTES_REQUIRED'
  | 'SELLER_REQUIRED'
  | 'TRAINER_REQUIRED'
  | 'SOURCE_REQUIRED'
  | 'THREE_WORD_NAME';

export interface EligibilityIssue {
  code: EligibilityCode;
  overridable: boolean;
  message: string;
}

export interface EligibilitySettings {
  requireIdentity: boolean;
  requireGuardianForMinors: boolean;
  ptRequiresGymMembership: boolean;
  ptMinAge: number;
  ptPlanTypeIds: string[];
  // MEM-ADD-004: details required when a member is added.
  requirePhoto: boolean;
  requireGender: boolean;
  requireBirthDate: boolean;
  requireEmergencyContact: boolean;
}

export interface EligibilityPlan {
  typeId: string | null;
  eligibleGender: Gender | null;
  minAge: number | null;
  maxAge: number | null;
  // MEM-ADD-004: the package needs a guardian whatever the member's age.
  guardianRequired: boolean;
}

export interface EligibilityMember {
  gender?: Gender | null;
  birthDate?: string | null;
  hasIdentity: boolean;
  hasGuardian: boolean;
  // A current gym subscription on the start date. A brand-new member has none.
  hasGymMembership: boolean;
  // MEM-ADD-004, checked only when a member is added.
  hasPhoto?: boolean;
  hasEmergencyContact?: boolean;
}

export const ADULT_AGE = 18;

export function checkEligibility(
  settings: EligibilitySettings,
  member: EligibilityMember,
  plan: EligibilityPlan | null,
  onDay: string,
  // registration: the member is being added now, so the required details from the settings apply too.
  options: { registration?: boolean } = {},
): EligibilityIssue[] {
  const issues: EligibilityIssue[] = [];
  const age = member.birthDate ? ageOn(member.birthDate, onDay) : null;

  if (settings.requireIdentity && !member.hasIdentity) {
    issues.push({ code: 'IDENTITY_REQUIRED', overridable: true, message: 'An identity document is required' });
  }
  if (settings.requireGuardianForMinors && !member.hasGuardian) {
    // Without a birth date the age is unknown, so leaving it empty must not skip the guardian rule.
    if (age === null) {
      issues.push({ code: 'GUARDIAN_BIRTH_DATE_REQUIRED', overridable: false, message: "Enter the birth date, or a guardian's name and phone" });
    } else if (age < ADULT_AGE) {
      issues.push({ code: 'GUARDIAN_REQUIRED', overridable: false, message: "A member under 18 needs a guardian's name and phone" });
    }
  }
  if (options.registration) {
    // Required details: the same override (with a reason) as the identity rule passes them.
    if (settings.requirePhoto && !member.hasPhoto) issues.push({ code: 'PHOTO_REQUIRED', overridable: true, message: "The member's photo is required" });
    if (settings.requireGender && !member.gender) issues.push({ code: 'GENDER_REQUIRED', overridable: true, message: 'Choose the gender' });
    if (settings.requireBirthDate && age === null) issues.push({ code: 'BIRTH_DATE_REQUIRED', overridable: true, message: 'Enter the birth date' });
    if (settings.requireEmergencyContact && !member.hasEmergencyContact) {
      issues.push({ code: 'EMERGENCY_CONTACT_REQUIRED', overridable: true, message: "Enter the emergency contact's name and phone" });
    }
  }
  if (!plan) return issues;

  // MEM-ADD-004: a package that needs a guardian, whatever the age. Never overridden, like the plan's other rules.
  const guardianAsked = issues.some((i) => i.code === 'GUARDIAN_REQUIRED' || i.code === 'GUARDIAN_BIRTH_DATE_REQUIRED');
  if (plan.guardianRequired && !member.hasGuardian && !guardianAsked) {
    issues.push({ code: 'PLAN_GUARDIAN_REQUIRED', overridable: false, message: "This package needs a guardian's name and phone" });
  }

  if (plan.eligibleGender) {
    if (!member.gender) issues.push({ code: 'PLAN_GENDER_REQUIRED', overridable: false, message: 'This plan is for one gender; choose the member\'s gender' });
    else if (member.gender !== plan.eligibleGender) issues.push({ code: 'PLAN_GENDER', overridable: false, message: 'This plan is for the other gender' });
  }
  if (plan.minAge !== null || plan.maxAge !== null) {
    if (age === null) {
      issues.push({ code: 'PLAN_BIRTH_DATE_REQUIRED', overridable: true, message: 'This plan has an age rule; enter the birth date' });
    } else if ((plan.minAge !== null && age < plan.minAge) || (plan.maxAge !== null && age > plan.maxAge)) {
      issues.push({ code: 'PLAN_AGE', overridable: false, message: 'The member\'s age is outside this plan\'s age range' });
    }
  }
  const isPersonalTraining = plan.typeId !== null && settings.ptPlanTypeIds.includes(plan.typeId);
  if (settings.ptRequiresGymMembership && isPersonalTraining) {
    if (age === null) issues.push({ code: 'PT_BIRTH_DATE_REQUIRED', overridable: true, message: 'Personal training needs the birth date' });
    else if (age < settings.ptMinAge) issues.push({ code: 'PT_MIN_AGE', overridable: true, message: `Personal training starts at age ${settings.ptMinAge}` });
    if (!member.hasGymMembership) {
      issues.push({ code: 'PT_GYM_MEMBERSHIP_REQUIRED', overridable: true, message: 'Personal training needs a current gym subscription' });
    }
  }
  return issues;
}

// The registration rules as stored in the subscription settings, or their defaults before anyone saved them.
export const DEFAULT_RULE_SETTINGS: EligibilitySettings = {
  requireIdentity: false,
  requireGuardianForMinors: false,
  ptRequiresGymMembership: false,
  ptMinAge: 16,
  ptPlanTypeIds: [],
  requirePhoto: false,
  requireGender: false,
  requireBirthDate: false,
  requireEmergencyContact: false,
};

export async function loadRuleSettings(db: Prisma.TransactionClient): Promise<EligibilitySettings> {
  const row = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: {
      requireIdentity: true, requireGuardianForMinors: true, ptRequiresGymMembership: true, ptMinAge: true, ptPlanTypeIds: true,
      requirePhoto: true, requireGender: true, requireBirthDate: true, requireEmergencyContact: true,
    },
  });
  return row ?? DEFAULT_RULE_SETTINGS;
}

// The same check on every way a member is added or a subscription is sold: the add-member form, quick
// registration, converting a lead and selling from the member's profile. A rule with no override refuses;
// an overridable one needs member.identity.override and a written reason. Returns the rules passed by override.
export function enforceEligibility(issues: EligibilityIssue[], canOverride: boolean, reason: string | undefined): EligibilityIssue[] {
  const hard = issues.filter((i) => !i.overridable);
  if (hard.length) throw new BadRequestException(hard.map((i) => i.message).join('; '));
  if (issues.length === 0) return [];
  if (!canOverride) {
    throw new ForbiddenException(`${issues.map((i) => i.message).join('; ')}. Only a user with member.identity.override can save past this`);
  }
  if (!reason) throw new BadRequestException('Write the reason for the override');
  return issues;
}

// MEM-ADD-004: a member photo is a PNG, JPEG or WebP data URL of at most this many characters (about 88 KB).
export const PHOTO_MAX_LENGTH = 120_000;
export const PHOTO_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
