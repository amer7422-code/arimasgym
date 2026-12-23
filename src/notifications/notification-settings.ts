import type { Prisma, PrismaClient } from "@prisma/client";
import { ENDED_LOOKBACK_DAYS } from "./sources/subscriptions";
import { FAILED_MESSAGES_LOOKBACK_HOURS } from "./sources/whatsapp";
import { RECEIVE_KINDS, type ReceiveKind } from "./sources/types";

const RECEIVE_KIND_KEYS: readonly ReceiveKind[] = RECEIVE_KINDS.map((k) => k.kind);

// SET-NOTIFY-05 (owner's "ابدأ البناء", 2026-12-23): the club-wide settings of the notification centre. They sit on
// top of the Roles switches and each employee's exceptions: a kind the club turns off reaches nobody, and the two
// limits replace numbers that were fixed in code. A missing row means the defaults, which are what the bell did
// before this change.
export const ENDED_LOOKBACK_RANGE = { min: 1, max: 30 } as const;
export const WHATSAPP_FAILED_RANGE = { min: 1, max: 168 } as const;

export interface NotificationSettingsResponse {
  // Every kind with whether the club leaves it on, in the order of Roles > "الإشعارات والتنبيهات".
  kinds: { kind: ReceiveKind; enabled: boolean }[];
  endedLookbackDays: number;
  whatsappFailedHours: number;
}

export interface NotificationSettingsState {
  disabled: ReadonlySet<ReceiveKind>;
  endedLookbackDays: number;
  whatsappFailedHours: number;
}

type Db = PrismaClient | Prisma.TransactionClient;

export async function loadNotificationSettings(
  db: Db,
): Promise<NotificationSettingsState> {
  const row = await db.notificationSettings.findUnique({ where: { id: 1 } });
  const disabled = new Set<ReceiveKind>();
  for (const kind of row?.disabledKinds ?? [])
    if ((RECEIVE_KIND_KEYS as readonly string[]).includes(kind))
      disabled.add(kind as ReceiveKind);
  return {
    disabled,
    endedLookbackDays: row?.endedLookbackDays ?? ENDED_LOOKBACK_DAYS,
    whatsappFailedHours:
      row?.whatsappFailedHours ?? FAILED_MESSAGES_LOOKBACK_HOURS,
  };
}

export function toSettingsResponse(
  state: NotificationSettingsState,
): NotificationSettingsResponse {
  return {
    kinds: RECEIVE_KIND_KEYS.map((kind) => ({
      kind,
      enabled: !state.disabled.has(kind),
    })),
    endedLookbackDays: state.endedLookbackDays,
    whatsappFailedHours: state.whatsappFailedHours,
  };
}
