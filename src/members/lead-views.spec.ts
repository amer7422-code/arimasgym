import { groupSources, sourceNames } from './lead-views.service';

describe('LEADS-01 leads in numbers', () => {
  it('puts a source on one row whatever its spaces and letter case, the most leads first', () => {
    expect(groupSources([
      { source: 'Instagram', status: 'NEW', count: 2 },
      { source: ' instagram ', status: 'CONVERTED', count: 1 },
      { source: null, status: 'LOST', count: 1 },
      { source: '  ', status: 'NEW', count: 1 },
      { source: 'صديق', status: 'CONVERTED', count: 4 },
    ])).toEqual([
      { source: 'صديق', total: 4, converted: 4, lost: 0 },
      { source: 'Instagram', total: 3, converted: 1, lost: 0 },
      { source: null, total: 2, converted: 0, lost: 1 },
    ]);
  });

  it("offers the club's own sources first, then others already used, each once", () => {
    expect(sourceNames(['إنستغرام', 'Walk in'], ['walk in', ' صديق ', null, ''])).toEqual(['إنستغرام', 'Walk in', 'صديق']);
  });
});
