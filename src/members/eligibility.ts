import type { Gender } from '@prisma/client';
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
  options: { includeRegistrationRequirements?: boolean } = {},
): EligibilityIssue[] {
  const issues: EligibilityIssue[] = [];
  const age = member.birthDate ? ageOn(member.birthDate, onDay) : null;

  if (options.includeRegistrationRequirements !== false && settings.requireIdentity && !member.hasIdentity) {
    issues.push({ code: 'IDENTITY_REQUIRED', overridable: true, message: 'An identity document is required' });
  }
  if (options.includeRegistrationRequirements !== false && settings.requireGuardianForMinors && !member.hasGuardian) {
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
