import { resourceNameKey, validateResource } from './branch-resources';

describe('branch resources (F-54)', () => {
  const ok = { name: 'Studio A', type: 'STUDIO' as const, capacity: 25, notes: null };

  it('normalises names so spacing and case do not create duplicates', () => {
    expect(resourceNameKey('  Studio A ')).toBe('studio a');
    expect(resourceNameKey('STUDIO A')).toBe(resourceNameKey('studio a'));
    expect(resourceNameKey(' قاعة اللياقة ')).toBe('قاعة اللياقة');
  });

  it('accepts valid resources, and equipment without capacity', () => {
    expect(validateResource(ok)).toBeNull();
    expect(validateResource({ name: 'Rowing machine 3', type: 'EQUIPMENT', capacity: null, notes: 'Concept2' })).toBeNull();
    expect(validateResource({ ...ok, capacity: 1 })).toBeNull();
    expect(validateResource({ ...ok, capacity: 500 })).toBeNull();
  });

  it('rejects bad names, types, capacities and notes', () => {
    expect(validateResource({ ...ok, name: ' A ' })).toContain('2 to 80');
    expect(validateResource({ ...ok, name: 'x'.repeat(81) })).toContain('2 to 80');
    expect(validateResource({ ...ok, type: 'GARAGE' as never })).toContain('type must be');
    expect(validateResource({ ...ok, capacity: 0 })).toContain('1 to 500');
    expect(validateResource({ ...ok, capacity: 501 })).toContain('1 to 500');
    expect(validateResource({ ...ok, capacity: 2.5 })).toContain('whole number');
    expect(validateResource({ ...ok, capacity: null })).toContain('required except for EQUIPMENT');
    expect(validateResource({ ...ok, notes: 'n'.repeat(501) })).toContain('500');
  });
});
