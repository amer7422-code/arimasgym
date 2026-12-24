import { Prisma } from '@prisma/client';
import { debtRule, DEFAULT_ENTRY_SETTINGS, loadEntrySettings, toEntrySettingsResponse, type EntrySettings } from './entry-settings';

type Db = Parameters<typeof loadEntrySettings>[0];
const d = (value: string) => new Prisma.Decimal(value);
const settings = (debtMode: EntrySettings['debtMode'], debtAllowance = '0'): EntrySettings => ({ debtMode, debtAllowance: d(debtAllowance) });

describe('SET-DEBT-06 debt entry rule', () => {
  it('blocks any amount above zero by default, as F-37 did', () => {
    expect(debtRule(d('0.01'), DEFAULT_ENTRY_SETTINGS)).toBe('BLOCK');
    expect(debtRule(d('15000.00'), DEFAULT_ENTRY_SETTINGS)).toBe('BLOCK');
  });

  it('never triggers on a zero balance or a credit', () => {
    for (const mode of ['BLOCK', 'WARN', 'IGNORE'] as const) {
      expect(debtRule(d('0'), settings(mode))).toBeNull();
      expect(debtRule(d('-500.00'), settings(mode))).toBeNull();
    }
  });

  it('applies only above the allowance', () => {
    expect(debtRule(d('500.00'), settings('BLOCK', '500'))).toBeNull();
    expect(debtRule(d('500.01'), settings('BLOCK', '500'))).toBe('BLOCK');
    expect(debtRule(d('499.99'), settings('WARN', '500'))).toBeNull();
    expect(debtRule(d('800.00'), settings('WARN', '500'))).toBe('WARN');
  });

  it('warns instead of blocking in WARN mode and does nothing in IGNORE mode', () => {
    expect(debtRule(d('15000.00'), settings('WARN'))).toBe('WARN');
    expect(debtRule(d('15000.00'), settings('IGNORE'))).toBeNull();
  });

  it('reads a missing row as the old rule', async () => {
    const empty = { memberEntrySettings: { findUnique: async () => null } } as unknown as Db;
    await expect(loadEntrySettings(empty, 'b')).resolves.toEqual(DEFAULT_ENTRY_SETTINGS);
    const saved = { memberEntrySettings: { findUnique: async () => ({ debtMode: 'WARN', debtAllowance: d('250.5') }) } } as unknown as Db;
    const loaded = await loadEntrySettings(saved, 'b');
    expect(toEntrySettingsResponse('b', 'SDG', loaded)).toEqual({ branchId: 'b', currency: 'SDG', debtMode: 'WARN', debtAllowance: '250.50' });
  });
});
