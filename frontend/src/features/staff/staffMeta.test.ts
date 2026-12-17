import { describe, expect, it } from 'vitest';
import { HOME_PAGES, classificationsForRole, generatePassword, homePageName, pagesFor } from './staffMeta';

describe('staff screen helpers (HR-STAFF-02)', () => {
  it('suggests the classifications that match the role picked', () => {
    expect(classificationsForRole('TRAINER')).toEqual(['TRAINER']);
    expect(classificationsForRole('BRANCH_MANAGER')).toEqual(['ADMIN']);
    expect(classificationsForRole('RECEPTIONIST')).toEqual(['OTHER']);
    expect(classificationsForRole('KIOSK')).toEqual([]);
  });

  it('offers only the home pages the role can open, always with the dashboard', () => {
    expect(pagesFor([]).map((page) => page.key)).toEqual(['home']);
    const trainer = pagesFor(['member.read']).map((page) => page.key);
    expect(trainer).toEqual(['home', 'members', 'subscriptions']);
    const pos = pagesFor(['pos.sell']).map((page) => page.key);
    expect(pos).not.toContain('pos');
    expect(pagesFor(['pos.sell', 'product.read']).map((page) => page.key)).toContain('pos');
  });

  it('names an unknown home page as the dashboard', () => {
    expect(homePageName('reports', true)).toBe('التقارير');
    expect(homePageName('nothing', false)).toBe('Dashboard');
    expect(HOME_PAGES[0]?.key).toBe('home');
  });

  it('generates a temporary password the server accepts', () => {
    const password = generatePassword();
    expect(password).toHaveLength(16);
    expect(password).toMatch(/\d/);
    expect(password).toMatch(/[A-Za-z]/);
  });
});
