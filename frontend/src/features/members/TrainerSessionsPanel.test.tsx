// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  askConfirm: vi.fn(),
  askText: vi.fn(),
}));

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
  apiRequest: mocks.apiRequest,
}));
vi.mock('../../shared/ui/ConfirmDialog', () => ({
  askConfirm: mocks.askConfirm,
  askText: mocks.askText,
}));
// TRN-FILE-01: the planned sessions have their own tests.
vi.mock('../trainers/MemberPlannedSessions', () => ({ default: () => null }));

import { ApiError } from '../../api/client';
import TrainerSessionsPanel from './TrainerSessionsPanel';
import type { MemberTrainerSessions } from './trainerSessions';

type Sub = MemberTrainerSessions['subscriptions'][number];
type Init = { method?: string; body?: Record<string, unknown> };
const LIST = '/members/m1/trainer-sessions?branchId=b1';
const RECORD = '/subscriptions/s1/trainer-sessions';
const refusal = (message: string) =>
  new (ApiError as unknown as new (message: string, status: number) => Error)(
    message,
    409,
  );

const sub = (over: Partial<Sub> = {}): Sub => ({
  subscriptionId: 's1',
  planName: 'تدريب خاص',
  state: 'ACTIVE',
  startDate: '2026-12-01',
  endDate: '2026-12-31',
  trainerId: 't1',
  trainerName: 'سامي',
  mode: 'ON_TRAINING_COMPLETION',
  remaining: 5,
  completedToday: 0,
  canComplete: true,
  blockedReason: null,
  ...over,
});
const sessions = (
  over: Partial<MemberTrainerSessions> = {},
): MemberTrainerSessions => ({
  memberId: 'm1',
  branchId: 'b1',
  canReverse: false,
  subscriptions: [sub()],
  entries: [],
  ...over,
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeEach(() => {
  mocks.apiRequest.mockReset();
  mocks.askConfirm.mockReset();
  mocks.askConfirm.mockResolvedValue(true);
  mocks.askText.mockReset();
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

const button = (view: HTMLElement, label: string) =>
  Array.from(view.querySelectorAll('button')).find(
    (b) => b.textContent === label,
  ) as HTMLButtonElement | undefined;
const posts = () =>
  mocks.apiRequest.mock.calls.filter(
    ([, init]) => (init as Init | undefined)?.method === 'POST',
  );

async function render(showComplete = true) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <TrainerSessionsPanel
        branchId="b1"
        isArabic
        memberId="m1"
        memberName="علي"
        showComplete={showComplete}
      />,
    ),
  );
  return container;
}

describe('the member file → trainer sessions (TRN-SESS-01)', () => {
  it('asks first, records the session and shows the new balance', async () => {
    let left = 5;
    mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
      if (path === LIST && !init)
        return sessions({ subscriptions: [sub({ remaining: left })] });
      if (path === RECORD) {
        left -= 1;
        return { id: 'c1', subscriptionId: 's1', remaining: left };
      }
      throw new Error(path);
    });
    const view = await render();
    expect(view.textContent).toContain('المتبقي 5');
    await act(async () => button(view, 'اكتملت الجلسة')?.click());
    expect(mocks.askConfirm).toHaveBeenCalledTimes(1);
    expect(posts()).toEqual([
      [
        RECORD,
        expect.objectContaining({
          body: { branchId: 'b1' },
          headers: { 'Idempotency-Key': expect.any(String) },
        }),
      ],
    ]);
    expect(view.querySelector('[role="status"]')?.textContent).toContain(
      'المتبقي 4',
    );
  });

  it('records nothing when the person says no', async () => {
    mocks.apiRequest.mockResolvedValue(sessions());
    mocks.askConfirm.mockResolvedValue(false);
    const view = await render();
    await act(async () => button(view, 'اكتملت الجلسة')?.click());
    expect(posts()).toEqual([]);
  });

  it('asks again before a second session on the same day', async () => {
    mocks.apiRequest.mockImplementation(async (path: string, init?: Init) => {
      if (!init)
        return sessions({ subscriptions: [sub({ completedToday: 1 })] });
      if (path === RECORD && !init.body?.again)
        throw refusal(
          'ALREADY_TODAY: a trainer session was already recorded today',
        );
      return { id: 'c2', subscriptionId: 's1', remaining: 3 };
    });
    const view = await render();
    await act(async () => button(view, 'اكتملت الجلسة')?.click());
    expect(mocks.askConfirm).toHaveBeenCalledTimes(2);
    expect(posts().map(([, init]) => (init as Init).body)).toEqual([
      { branchId: 'b1' },
      { branchId: 'b1', again: true },
    ]);
  });

  it('says why a session cannot be recorded, in plain words', async () => {
    mocks.apiRequest.mockImplementation(async (_path: string, init?: Init) => {
      if (!init) return sessions();
      throw refusal(
        'SUBSCRIPTION_FROZEN: a trainer session cannot be recorded on this subscription now',
      );
    });
    const view = await render();
    await act(async () => button(view, 'اكتملت الجلسة')?.click());
    expect(view.querySelector('[role="alert"]')?.textContent).toBe(
      'الاشتراك مجمّد.',
    );
  });

  it('hides the button when Settings hides it, for others, and when the check-in takes the sessions', async () => {
    mocks.apiRequest.mockResolvedValue(
      sessions({
        subscriptions: [
          sub({ subscriptionId: 's2', canComplete: false }),
          sub({
            subscriptionId: 's3',
            mode: 'ON_EACH_CHECK_IN',
            blockedReason: 'DEDUCTED_AT_CHECK_IN',
          }),
        ],
      }),
    );
    expect(button(await render(), 'اكتملت الجلسة')).toBeUndefined();
    act(() => root?.unmount());
    container?.remove();
    mocks.apiRequest.mockResolvedValue(sessions());
    expect(button(await render(false), 'اكتملت الجلسة')).toBeUndefined();
  });

  it('stops the button at zero and lets a manager take a session back with a reason', async () => {
    const entry = {
      id: 'c1',
      subscriptionId: 's1',
      planName: 'تدريب خاص',
      branchName: 'فرع',
      at: '2026-12-25T10:00:00.000Z',
      source: 'TRAINING_COMPLETED',
      trainerName: 'سامي',
      recordedByName: 'سامي',
      reversedAt: null,
      reversedByName: null,
      reversalReason: null,
    };
    mocks.apiRequest.mockImplementation(async (_path: string, init?: Init) =>
      init
        ? { id: 'c1', subscriptionId: 's1', remaining: 1 }
        : sessions({
            canReverse: true,
            subscriptions: [
              sub({ remaining: 0, blockedReason: 'NO_TRAINER_SESSIONS' }),
            ],
            entries: [entry],
          }),
    );
    mocks.askText.mockResolvedValue(' سُجلت بالخطأ ');
    const view = await render();
    expect(button(view, 'اكتملت الجلسة')?.disabled).toBe(true);
    expect(view.textContent).toContain('انتهى رصيد جلسات المدرب.');
    await act(async () => button(view, 'إلغاء')?.click());
    expect(posts()).toEqual([
      [
        '/trainer-sessions/c1/reverse',
        { method: 'POST', body: { reason: 'سُجلت بالخطأ' } },
      ],
    ]);
  });

  it('shows nothing for a member without trainer sessions', async () => {
    mocks.apiRequest.mockResolvedValue(
      sessions({ subscriptions: [], entries: [] }),
    );
    expect((await render()).textContent).toBe('');
  });
});
