import { DEFAULT_TEMPLATES } from './default-templates';
import { PLACEHOLDERS, placeholderAllowed, placeholdersFor, placeholdersIn, renderSample, templateProblems } from './placeholders';

describe('WhatsApp placeholders (WA-001)', () => {
  it('has unique keys', () => {
    const keys = PLACEHOLDERS.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('finds the distinct placeholders of a text in order', () => {
    expect(placeholdersIn('Hi {name}, {package} ends {end_date}. Bye {name}')).toEqual(['name', 'package', 'end_date']);
    expect(placeholdersIn('No placeholders, {Not_valid} or { spaced }')).toEqual([]);
  });

  it('limits each category to the data its message will have', () => {
    expect(placeholderAllowed('WELCOME', 'name')).toBe(true);
    expect(placeholderAllowed('WELCOME', 'end_date')).toBe(false);
    expect(placeholderAllowed('ATTENDANCE', 'parent_name')).toBe(true);
    expect(placeholderAllowed('RENEWAL_REMINDER', 'parent_name')).toBe(false);
    expect(placeholderAllowed('TRAINING_SESSIONS', 'total_sessions')).toBe(true);
    expect(placeholderAllowed('DAILY_SUMMARY', 'coach_breakdown')).toBe(true);
    expect(placeholderAllowed('DAILY_SUMMARY', 'name')).toBe(false);
    expect(placeholderAllowed('GENERAL', 'made_up')).toBe(false);
    expect(placeholdersFor('INVITATION').map((p) => p.key)).toEqual(expect.arrayContaining(['friend_name', 'client_name', 'package', 'gym_name']));
    expect(placeholdersFor('TRAINING_SESSIONS').map((p) => p.key)).toEqual(expect.arrayContaining(['coach_name', 'package', 'date', 'rate_link', 'total_sessions']));
    expect(placeholdersFor('ATTENDANCE').map((p) => p.key)).toEqual(expect.arrayContaining(['parent_name', 'client_name', 'date', 'time', 'branch_name', 'gym_name']));
  });

  it('accepts a plain template and rejects unknown or out-of-category placeholders', () => {
    expect(templateProblems({ category: 'WELCOME', body: 'Welcome {name} to {gym_name}' })).toEqual([]);
    expect(templateProblems({ category: 'WELCOME', body: 'Hi {nickname}' })).toEqual(['Unknown placeholder {nickname}']);
    expect(templateProblems({ category: 'WELCOME', body: 'Ends {end_date}' })).toEqual(['Placeholder {end_date} is not available for WELCOME templates']);
  });

  it('requires the provider body variables to match the text exactly', () => {
    const base = { category: 'RENEWAL_REMINDER' as const, body: 'Hi {name}, {package} ends {end_date}', providerTemplateName: 'membership_renewal' };
    expect(templateProblems({ ...base, bodyVariables: ['name', 'package', 'end_date'] })).toEqual([]);
    expect(templateProblems({ ...base, bodyVariables: ['name', 'package'] })).toEqual([
      'The provider body variables (2) must be exactly the placeholders in the text (3)',
    ]);
    expect(templateProblems({ ...base, bodyVariables: ['name', 'package', 'end_date', 'name'] })).toContain('The provider body variables repeat a placeholder');
    expect(templateProblems({ ...base, bodyVariables: ['name', 'package', 'end_date'], headerVariables: ['gym_name', 'branch_name'] })).toContain(
      'The provider allows at most one header variable',
    );
    expect(templateProblems({ ...base, bodyVariables: ['name', 'package', 'end_date'], headerVariables: ['parent_name'] })).toContain(
      'Provider header variable parent_name is not available for RENEWAL_REMINDER templates',
    );
  });

  it('refuses provider variables without an approved template name', () => {
    expect(templateProblems({ category: 'WELCOME', body: 'Hi {name}', bodyVariables: ['name'] })).toEqual([
      'Provider variables need an approved provider template name',
    ]);
  });

  it('fills the preview with sample values and leaves unknown keys as written', () => {
    expect(renderSample('Hi {name}, {unknown}')).toBe('Hi أحمد, {unknown}');
  });

  it('ships only valid built-in templates with unique keys', () => {
    const keys = DEFAULT_TEMPLATES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const template of DEFAULT_TEMPLATES) {
      expect(templateProblems({ category: template.category, body: template.body })).toEqual([]);
      expect(template.key.length).toBeLessThanOrEqual(40);
      expect([...template.name].length).toBeLessThanOrEqual(80);
      expect([...template.body].length).toBeLessThanOrEqual(1024);
    }
  });
});
