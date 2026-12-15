import { summaryText } from './daily-summary.service';

describe('summaryText (WA-007)', () => {
  it('writes one block per branch with payment methods in Arabic and refusals only when there were any', () => {
    const text = summaryText(
      '2026-12-14',
      [
        {
          branch: 'الرئيسي',
          newMembers: 3,
          newSubscriptions: 2,
          entries: 41,
          denied: 2,
          collected: '125,000',
          currency: 'SDG',
          byMethod: [
            { method: 'CASH', amount: '100,000' },
            { method: 'MOBILE_WALLET', amount: '25,000' },
          ],
          endingSoon: 5,
          ended: 1,
        },
        { branch: 'الشمال', newMembers: 0, newSubscriptions: 0, entries: 7, denied: 0, collected: '0', currency: 'SDG', byMethod: [], endingSoon: 0, ended: 0 },
      ],
      3,
    );
    expect(text).toBe(
      [
        'ملخص ARIMAS GYM ليوم 2026-12-14',
        '',
        'فرع الرئيسي:',
        '• أعضاء جدد: 3',
        '• اشتراكات جديدة: 2',
        '• دخول: 41 (رُفض 2)',
        '• التحصيل: 125,000 SDG (نقدي 100,000، محفظة 25,000)',
        '• تنتهي خلال 3 أيام: 5',
        '• انتهت أمس: 1',
        '',
        'فرع الشمال:',
        '• أعضاء جدد: 0',
        '• اشتراكات جديدة: 0',
        '• دخول: 7',
        '• التحصيل: 0 SDG',
        '• تنتهي خلال 3 أيام: 0',
        '• انتهت أمس: 0',
      ].join('\n'),
    );
  });

  it('says so when the person has no branch', () => {
    expect(summaryText('2026-12-14', [], 3)).toBe('ملخص ARIMAS GYM ليوم 2026-12-14\nلا يوجد فرع مرتبط بك.');
  });
});
