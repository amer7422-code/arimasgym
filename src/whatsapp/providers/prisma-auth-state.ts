import { createHash } from 'node:crypto';
import type { AuthenticationCreds, AuthenticationState, SignalDataSet, SignalDataTypeMap } from 'baileys';
import type { PrismaService } from '../../prisma/prisma.service';
import { openSessionValue, sealSessionValue } from './session-crypto';

// WA-002: Baileys' authentication state kept in whatsapp_session_entries instead of files, so a redeploy on
// Render keeps the link. Each entry is JSON (Baileys' BufferJSON) sealed with WHATSAPP_SESSION_KEY.

// The parts of the Baileys module this file needs; passed in because Baileys is an ES module loaded at run time.
export interface BaileysAuthLib {
  BufferJSON: { replacer(key: string, value: unknown): unknown; reviver(key: string, value: unknown): unknown };
  initAuthCreds(): AuthenticationCreds;
  proto: { Message: { AppStateSyncKeyData: { fromObject(value: never): unknown } } };
}

// The stored session was sealed with another key (WHATSAPP_SESSION_KEY changed): the number must be linked again.
export class SessionKeyMismatchError extends Error {
  constructor() {
    super('Stored WhatsApp session cannot be opened with the current WHATSAPP_SESSION_KEY');
  }
}

const MAX_KEY_LENGTH = 200;

export function entryKey(type: string, id: string): string {
  const raw = `${type}:${id}`;
  return raw.length <= MAX_KEY_LENGTH ? raw : `${type}:h:${createHash('sha256').update(id).digest('hex')}`;
}

export async function hasStoredSession(prisma: PrismaService, accountId: string): Promise<boolean> {
  const row = await prisma.whatsappSessionEntry.findUnique({ where: { accountId_key: { accountId, key: 'creds' } }, select: { accountId: true } });
  return row !== null;
}

export async function clearStoredSession(prisma: PrismaService, accountId: string): Promise<void> {
  await prisma.whatsappSessionEntry.deleteMany({ where: { accountId } });
}

export async function usePrismaAuthState(
  prisma: PrismaService,
  sessionKey: Buffer,
  accountId: string,
  lib: BaileysAuthLib,
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const encode = (value: unknown): string => JSON.stringify(value, lib.BufferJSON.replacer);
  const decode = (text: string): unknown => JSON.parse(text, lib.BufferJSON.reviver);

  const open = (key: string, value: Uint8Array): unknown => {
    const text = openSessionValue(sessionKey, accountId, key, value);
    if (text === null) throw new SessionKeyMismatchError();
    return decode(text);
  };

  const upsert = (key: string, value: unknown) => {
    // Prisma's Bytes field takes a Uint8Array backed by a plain ArrayBuffer; Buffer.concat may be pooled.
    const sealed = new Uint8Array(sealSessionValue(sessionKey, accountId, key, encode(value)));
    return prisma.whatsappSessionEntry.upsert({
      where: { accountId_key: { accountId, key } },
      create: { accountId, key, value: sealed },
      update: { value: sealed },
    });
  };
  const write = async (key: string, value: unknown): Promise<void> => {
    await upsert(key, value);
  };

  const credsRow = await prisma.whatsappSessionEntry.findUnique({ where: { accountId_key: { accountId, key: 'creds' } } });
  const creds = credsRow ? (open('creds', credsRow.value) as AuthenticationCreds) : lib.initAuthCreds();

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
        const keys = ids.map((id) => entryKey(type, id));
        const rows = await prisma.whatsappSessionEntry.findMany({ where: { accountId, key: { in: keys } } });
        const byKey = new Map(rows.map((row) => [row.key, row.value]));
        const result: { [id: string]: SignalDataTypeMap[T] } = {};
        ids.forEach((id, index) => {
          const stored = byKey.get(keys[index]);
          if (!stored) return;
          let value = open(keys[index], stored);
          if (type === 'app-state-sync-key' && value) value = lib.proto.Message.AppStateSyncKeyData.fromObject(value as never);
          result[id] = value as SignalDataTypeMap[T];
        });
        return result;
      },
      // One transaction per batch, so a crash never leaves half of a key rotation stored.
      set: async (data: SignalDataSet) => {
        const writes: ReturnType<typeof upsert>[] = [];
        const removals: string[] = [];
        for (const [type, entries] of Object.entries(data)) {
          for (const [id, value] of Object.entries(entries ?? {})) {
            const key = entryKey(type, id);
            if (value === null || value === undefined) removals.push(key);
            else writes.push(upsert(key, value));
          }
        }
        await prisma.$transaction([...writes, prisma.whatsappSessionEntry.deleteMany({ where: { accountId, key: { in: removals } } })]);
      },
    },
  };

  return { state, saveCreds: () => write('creds', state.creds) };
}
