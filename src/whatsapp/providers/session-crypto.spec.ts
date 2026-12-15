import { openSessionValue, sealSessionValue } from './session-crypto';

describe('session encryption', () => {
  const key = Buffer.alloc(32, 1);
  const account = '7d0b5a52-2f3e-4a7b-9d55-0b6c4f0e9a10';

  it('opens what it sealed and never stores the plaintext', () => {
    const sealed = sealSessionValue(key, account, 'creds', '{"noiseKey":"secret-material"}');
    expect(sealed.toString('utf8')).not.toContain('secret-material');
    expect(openSessionValue(key, account, 'creds', sealed)).toBe('{"noiseKey":"secret-material"}');
  });

  it('uses a fresh IV each time', () => {
    const a = sealSessionValue(key, account, 'creds', 'same');
    const b = sealSessionValue(key, account, 'creds', 'same');
    expect(a.equals(b)).toBe(false);
  });

  it('refuses another key, another account, another entry or a changed byte', () => {
    const sealed = sealSessionValue(key, account, 'pre-key:1', 'value');
    expect(openSessionValue(Buffer.alloc(32, 2), account, 'pre-key:1', sealed)).toBeNull();
    expect(openSessionValue(key, 'another-account', 'pre-key:1', sealed)).toBeNull();
    expect(openSessionValue(key, account, 'pre-key:2', sealed)).toBeNull();
    const tampered = Buffer.from(sealed);
    tampered[tampered.length - 1] ^= 0xff;
    expect(openSessionValue(key, account, 'pre-key:1', tampered)).toBeNull();
    expect(openSessionValue(key, account, 'pre-key:1', Buffer.alloc(10))).toBeNull();
  });
});
