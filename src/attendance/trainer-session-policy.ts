import type { TrainerSessionDeductionMode } from '@prisma/client';

// Entry attendance and PT completion are separate events. Only the two explicitly
// attendance-triggered policies may consume a trainer session from a check-in.
export function shouldConsumeTrainerSessionOnCheckIn(
  mode: TrainerSessionDeductionMode,
  alreadyUsedToday: boolean,
): boolean {
  if (mode === 'ON_EACH_CHECK_IN') return true;
  if (mode === 'ONCE_PER_DAY') return !alreadyUsedToday;
  return false;
}
