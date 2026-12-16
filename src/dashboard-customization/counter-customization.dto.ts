import { IsIn, IsObject } from 'class-validator';

export type CounterPage = 'subscriptions' | 'packages';

export class SetCounterCustomizationDto {
  @IsIn(['subscriptions', 'packages'])
  page!: CounterPage;

  @IsObject()
  settings!: Record<string, unknown>;
}
