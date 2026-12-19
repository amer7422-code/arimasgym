import { shouldConsumeTrainerSessionOnCheckIn } from './trainer-session-policy';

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
