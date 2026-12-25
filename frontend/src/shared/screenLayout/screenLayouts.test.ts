import { describe, expect, it } from 'vitest';
import { defaultLayout, fieldRequired, fieldShown, isShown, SCREEN_CATALOG, type ScreenLayout } from './screenLayouts';

describe('screen layouts', () => {
  it('shows every item of a screen until its layout loads', () => {
    const layout = defaultLayout('leads');
    expect(layout.fields).toEqual({ source: 'OPTIONAL', nextFollowUpAt: 'OPTIONAL', assignedTo: 'OPTIONAL' });
    expect(Object.values(layout.buttons).every((mode) => mode === 'SHOWN')).toBe(true);
    expect(Object.keys(layout.columns)).toEqual(Object.keys(SCREEN_CATALOG.leads!.columns));
    expect(layout.canManage).toBe(false);
  });

  it('reads hidden, shown and required items', () => {
    const layout: ScreenLayout = {
      screen: 'leads',
      fields: { source: 'REQUIRED', nextFollowUpAt: 'HIDDEN' },
      buttons: { followUp: 'SHOWN', convert: 'HIDDEN', markLost: 'SHOWN' },
      columns: { source: 'HIDDEN', followDate: 'SHOWN' },
      canManage: true,
    };
    expect(fieldShown(layout, 'source')).toBe(true);
    expect(fieldRequired(layout, 'source')).toBe(true);
    expect(fieldShown(layout, 'nextFollowUpAt')).toBe(false);
    expect(isShown(layout, 'buttons', 'convert')).toBe(false);
    expect(isShown(layout, 'columns', 'followDate')).toBe(true);
    // An item the server does not know yet stays shown.
    expect(isShown(layout, 'buttons', 'later')).toBe(true);
  });

  it('gives an unknown screen an empty layout', () => {
    expect(defaultLayout('nowhere')).toEqual({ screen: 'nowhere', fields: {}, buttons: {}, columns: {}, canManage: false });
  });
});
