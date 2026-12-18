import { describe, expect, it } from 'vitest';
import { clock, DEFAULT_LAYOUT, layoutOf, query, slotStarts } from './servicesShared';

describe('servicesShared', () => {
  it('fills a partial layout with the defaults', () => {
    expect(layoutOf(null)).toEqual(DEFAULT_LAYOUT);
    expect(layoutOf({ fields: { ...DEFAULT_LAYOUT.fields, description: 'REQUIRED' } }).fields.description).toBe('REQUIRED');
    expect(layoutOf({ rules: { useNoteRequired: true, paymentAtBooking: false } }).buttons.timesPreview).toBe('SHOWN');
  });

  it('previews appointment times like the server', () => {
    expect(slotStarts(600, 780, 60, null).map((s) => `${clock(s.start)}-${clock(s.end)}`)).toEqual(['10:00-11:00', '11:00-12:00', '12:00-13:00']);
    expect(slotStarts(600, 700, 30, 45)).toHaveLength(2);
    expect(slotStarts(600, 600, 30, null)).toEqual([]);
  });

  it('leaves empty values out of a query string', () => {
    expect(query({ branchId: 'b1', search: '', status: undefined })).toBe('?branchId=b1');
    expect(query({})).toBe('');
  });
});
