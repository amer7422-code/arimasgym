// MEM-ADD-002: the eleven answers of the sport and health profile. The last five are the health questions
// that the REQUIRED setting asks for before a member is saved.

export const HEALTH_FIELDS = [
  'goal',
  'fitnessLevel',
  'preferredTime',
  'daysPerWeek',
  'heightCm',
  'weightKg',
  'injuries',
  'medicalConditions',
  'medications',
  'allergies',
  'doctorClearance',
] as const;
export type HealthField = (typeof HEALTH_FIELDS)[number];

export const HEALTH_QUESTIONS: readonly HealthField[] = ['injuries', 'medicalConditions', 'medications', 'allergies', 'doctorClearance'];

export type HealthAnswers = Partial<Record<HealthField, string | number | boolean | null | undefined>>;

function given(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  return true;
}

export function healthCompletion(answers: HealthAnswers): { answered: number; total: number; healthQuestionsAnswered: boolean } {
  return {
    answered: HEALTH_FIELDS.filter((field) => given(answers[field])).length,
    total: HEALTH_FIELDS.length,
    healthQuestionsAnswered: HEALTH_QUESTIONS.every((field) => given(answers[field])),
  };
}

// Text answers are trimmed; an empty one is stored as null (not answered).
export function cleanText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}
