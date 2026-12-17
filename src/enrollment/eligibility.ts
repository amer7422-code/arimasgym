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
  | 'PT_GYM_MEMBERSHIP_REQUIRED';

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
}

export interface EligibilityPlan {
  typeId: string | null;
  eligibleGender: Gender | null;
  minAge: number | null;
  maxAge: number | null;
}

export interface EligibilityMember {
  gender?: Gender | null;
  birthDate?: string | null;
  hasIdentity: boolean;
  hasGuardian: boolean;
  // A current gym subscription on the start date. A brand-new member has none.
  hasGymMembership: boolean;
}

export const ADULT_AGE = 18;

export function checkEligibility(
  settings: EligibilitySettings,
  member: EligibilityMember,
  plan: EligibilityPlan | null,
  onDay: string,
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
  if (!plan) return issues;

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
};

export async function loadRuleSettings(db: Prisma.TransactionClient): Promise<EligibilitySettings> {
  const row = await db.subscriptionSettings.findUnique({
    where: { id: 1 },
    select: { requireIdentity: true, requireGuardianForMinors: true, ptRequiresGymMembership: true, ptMinAge: true, ptPlanTypeIds: true },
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
