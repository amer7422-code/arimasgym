export type FormFieldRule<T extends object> = (value: unknown, values: T) => string | undefined;
export type FormRules<T extends object> = Partial<Record<keyof T, FormFieldRule<T>>>;
export type FormErrors<T extends object> = Partial<Record<keyof T, string>>;

/** Runs only the rules supplied by the screen; business validation remains authoritative on the API. */
export function validateForm<T extends object>(values: T, rules: FormRules<T>): FormErrors<T> {
  const errors: FormErrors<T> = {};

  for (const field of Object.keys(rules) as (keyof T)[]) {
    const rule = rules[field];
    if (!rule) continue;
    const message = rule(values[field], values);
    if (message) errors[field] = message;
  }

  return errors;
}

export function required<T extends object>(message: string): FormFieldRule<T> {
  return (value) => {
    if (value === null || value === undefined || value === false) return message;
    if (typeof value === 'string' && value.trim().length === 0) return message;
    if (Array.isArray(value) && value.length === 0) return message;
    return undefined;
  };
}

/** Optional values pass; compose with required() when the field must be filled. */
export function email<T extends object>(message: string): FormFieldRule<T> {
  return (value) => {
    if (typeof value !== 'string' || value.trim() === '') return undefined;
    return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value.trim()) ? undefined : message;
  };
}

export function minLength<T extends object>(minimum: number, message: string): FormFieldRule<T> {
  return (value) => {
    if (typeof value !== 'string' || value.trim() === '') return undefined;
    return value.trim().length >= minimum ? undefined : message;
  };
}

export function matches<T extends object>(pattern: RegExp, message: string): FormFieldRule<T> {
  return (value) => {
    if (typeof value !== 'string' || value === '') return undefined;
    pattern.lastIndex = 0;
    return pattern.test(value) ? undefined : message;
  };
}
