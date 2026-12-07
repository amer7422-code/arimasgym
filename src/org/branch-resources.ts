// F-54: validation rules for branch resources. Pure functions; the database repeats them as CHECKs.

export const RESOURCE_TYPES = ['STUDIO', 'COURT', 'POOL', 'ROOM', 'ZONE', 'EQUIPMENT'] as const;
export type ResourceTypeName = (typeof RESOURCE_TYPES)[number];

export interface ResourceInput {
  name: string;
  type: ResourceTypeName;
  capacity: number | null;
  notes: string | null;
}

// The same name with other spacing or letter case is the same resource within a branch.
export function resourceNameKey(name: string): string {
  return name.trim().toLowerCase();
}

// Returns an error message, or null when valid.
export function validateResource(input: ResourceInput): string | null {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 80) return 'name must be 2 to 80 characters';
  if (!RESOURCE_TYPES.includes(input.type)) return `type must be one of ${RESOURCE_TYPES.join(', ')}`;
  if (input.capacity !== null && (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 500)) {
    return 'capacity must be a whole number from 1 to 500';
  }
  if (input.capacity === null && input.type !== 'EQUIPMENT') return 'capacity is required except for EQUIPMENT';
  if (input.notes !== null && input.notes.length > 500) return 'notes must be at most 500 characters';
  return null;
}
