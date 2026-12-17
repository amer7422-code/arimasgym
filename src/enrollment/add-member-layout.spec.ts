import { ADD_MEMBER_BUTTONS, ADD_MEMBER_FIELDS, hasThreeWords, readLayout, writeLayout } from './add-member-layout';

const NONE = { requirePhoto: false, requireGender: false, requireBirthDate: false, requireIdentity: false, requireEmergencyContact: false };

describe('MEM-ADD-005 add-member layout', () => {
  it('reads an empty layout as today\'s screen, with the new fields hidden', () => {
    const layout = readLayout({}, NONE);
    expect(layout.fields).toMatchObject({ phone: 'REQUIRED', email: 'HIDDEN', inviteCode: 'HIDDEN', photo: 'OPTIONAL', notes: 'OPTIONAL' });
    expect(Object.values(layout.buttons).every((mode) => mode === 'SHOWN')).toBe(true);
    expect(layout.rules).toEqual({ threeWordName: false });
    expect(Object.keys(layout.fields).sort()).toEqual(Object.keys(ADD_MEMBER_FIELDS).sort());
    expect(Object.keys(layout.buttons).sort()).toEqual(Object.keys(ADD_MEMBER_BUTTONS).sort());
  });

  it('lets the five "required" switches win, and keeps "hidden" in the JSON', () => {
    const layout = readLayout({ fields: { photo: 'HIDDEN', gender: 'HIDDEN' } }, { ...NONE, requireGender: true });
    expect(layout.fields.photo).toBe('HIDDEN');
    expect(layout.fields.gender).toBe('REQUIRED');
  });

  it('falls back to the default for anything it does not know', () => {
    const layout = readLayout({ fields: { phone: 'HIDDEN', email: 'SOMETIMES', colour: 'REQUIRED' }, buttons: { discount: 1 }, rules: { threeWordName: 'yes' } }, NONE);
    expect(layout.fields.phone).toBe('REQUIRED');
    expect(layout.fields.email).toBe('HIDDEN');
    expect(layout.buttons.discount).toBe('SHOWN');
    expect(layout.rules.threeWordName).toBe(false);
    expect(readLayout(null, NONE).fields.phone).toBe('REQUIRED');
    expect(readLayout([] as unknown as Record<string, unknown>, NONE).fields.phone).toBe('REQUIRED');
  });

  it('writes the switches from the layout and refuses what the screen does not know', () => {
    const written = writeLayout({ fields: { gender: 'REQUIRED', photo: 'HIDDEN', email: 'REQUIRED' }, buttons: { discount: 'HIDDEN' }, rules: { threeWordName: true } });
    expect(written.required).toEqual({ ...NONE, requireGender: true });
    const back = readLayout(written.json as Record<string, unknown>, written.required);
    expect(back.fields).toMatchObject({ gender: 'REQUIRED', photo: 'HIDDEN', email: 'REQUIRED', birthDate: 'OPTIONAL' });
    expect(back.buttons.discount).toBe('HIDDEN');
    expect(back.rules.threeWordName).toBe(true);
    expect(() => writeLayout({ fields: { colour: 'REQUIRED' } })).toThrow(RangeError);
    expect(() => writeLayout({ fields: { inviteCode: 'REQUIRED' } })).toThrow(RangeError);
    expect(() => writeLayout({ fields: { phone: 'HIDDEN' } })).toThrow(RangeError);
    expect(() => writeLayout({ buttons: { camera: 'OFF' } })).toThrow(RangeError);
    expect(() => writeLayout({ rules: { threeWordName: 'yes' } })).toThrow(RangeError);
  });

  it('counts the words of a name', () => {
    expect(hasThreeWords('أحمد محمد علي')).toBe(true);
    expect(hasThreeWords('  Sara   Ahmed  Ali ')).toBe(true);
    expect(hasThreeWords('عضو جديد')).toBe(false);
  });
});
