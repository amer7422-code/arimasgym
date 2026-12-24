import { evaluateTrainerSessionCompletion, shouldConsumeTrainerSessionOnCheckIn, type TrainerSessionTerms } from './trainer-session-policy';

describe('trainer-session check-in deduction policy', () => {
  it('deducts on every successful check-in when selected', () => {
    expect(shouldConsumeTrainerSessionOnCheckIn('ON_EACH_CHECK_IN', false)).toBe(true);
    expect(shouldConsumeTrainerSessionOnCheckIn('ON_EACH_CHECK_IN', true)).toBe(true);
  });

  it('deducts only once in the branch-local day when selected', () => {
    expect(shouldConsumeTrainerSessionOnCheckIn('ONCE_PER_DAY', false)).toBe(true);
    expect(shouldConsumeTrainerSessionOnCheckIn('ONCE_PER_DAY', true)).toBe(false);
  });

  it('does not treat a check-in as completion of a trainer session', () => {
    expect(shouldConsumeTrainerSessionOnCheckIn('ON_TRAINING_COMPLETION', false)).toBe(false);
  });
});

describe('recording a completed trainer session (TRN-SESS-01)', () => {
  const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
  const terms = (
    over: Partial<TrainerSessionTerms> = {},
  ): TrainerSessionTerms => ({
    status: 'ACTIVE',
    startDate: day('2026-12-01'),
    endDate: day('2026-12-31'),
    access: 'HOME_BRANCH',
    allowedBranchIds: ['a'],
    awaitingFirstVisit: false,
    trainerSessionDeductionMode: 'ON_TRAINING_COMPLETION',
    remainingTrainerSessions: 3,
    ...over,
  });
  const at = (sub: TrainerSessionTerms, branchId = 'a', today = '2026-12-25') =>
    evaluateTrainerSessionCompletion(sub, { today, branchId });

  it('allows it while the subscription is valid here and has trainer sessions left', () => {
    expect(at(terms())).toBeNull();
    expect(at(terms(), 'a', '2026-12-31')).toBeNull();
    expect(at(terms({ access: 'ALL_BRANCHES' }), 'b')).toBeNull();
  });

  it('refuses packages whose sessions the check-in takes, so none is taken twice', () => {
    expect(at(terms({ trainerSessionDeductionMode: 'ON_EACH_CHECK_IN' }))).toBe(
      'DEDUCTED_AT_CHECK_IN',
    );
    expect(at(terms({ trainerSessionDeductionMode: 'ONCE_PER_DAY' }))).toBe(
      'DEDUCTED_AT_CHECK_IN',
    );
  });

  it('says why a session cannot be recorded', () => {
    expect(at(terms({ status: 'FROZEN' }))).toBe('SUBSCRIPTION_FROZEN');
    expect(at(terms({ status: 'CANCELLED' }))).toBe('NO_VALID_SUBSCRIPTION');
    expect(at(terms({ status: 'SUSPENDED' }))).toBe('NO_VALID_SUBSCRIPTION');
    expect(at(terms(), 'a', '2027-01-01')).toBe('NO_VALID_SUBSCRIPTION');
    expect(at(terms(), 'a', '2026-11-30')).toBe('NO_VALID_SUBSCRIPTION');
    expect(at(terms({ awaitingFirstVisit: true }))).toBe('WAITING_FIRST_VISIT');
    expect(at(terms(), 'b')).toBe('BRANCH_NOT_ALLOWED');
    expect(at(terms({ remainingTrainerSessions: 0 }))).toBe(
      'NO_TRAINER_SESSIONS',
    );
    expect(at(terms({ remainingTrainerSessions: null }))).toBe(
      'NO_TRAINER_SESSIONS',
    );
  });
});
