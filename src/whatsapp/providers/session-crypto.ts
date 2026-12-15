import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// WA-002: a linked device's keys are encrypted at rest with AES-256-GCM.
// Stored value = 12-byte IV, 16-byte auth tag, then the ciphertext. The account id and the entry key are bound
// in as additional data, so a row copied to another account or key fails to decrypt.

const IV_BYTES = 12;
const TAG_BYTES = 16;

function aad(accountId: string, entryKey: string): Buffer {
  return Buffer.from(`wa-session-v1|${accountId}|${entryKey}`, 'utf8');
}

export function sealSessionValue(key: Buffer, accountId: string, entryKey: string, plaintext: string): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad(accountId, entryKey));
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

// Null when the value was not sealed with this key for this account and entry (wrong key, copied row, tampering).
export function openSessionValue(key: Buffer, accountId: string, entryKey: string, sealed: Uint8Array): string | null {
  const buffer = Buffer.from(sealed);
  if (buffer.length <= IV_BYTES + TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, buffer.subarray(0, IV_BYTES));
    decipher.setAAD(aad(accountId, entryKey));
    decipher.setAuthTag(buffer.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([decipher.update(buffer.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
