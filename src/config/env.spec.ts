import { parseEnv } from './env';

const SECRET = 'x'.repeat(32);

describe('parseEnv', () => {
  it('boots with defaults when only the JWT secret is set', () => {
    const result = parseEnv({ JWT_ACCESS_SECRET: SECRET });
    expect(result).toEqual({
      ok: true,
      env: {
        nodeEnv: 'development',
        port: 3000,
        corsOrigins: [],
        databaseConfigured: false,
        jwtAccessSecret: SECRET,
        accessTokenTtlSeconds: 900,
        refreshTokenTtlDays: 30,
        otpSender: 'log',
        whatsappCloudTokenConfigured: false,
        whatsappWebEnabled: false,
        whatsappSessionKey: null,
      },
    });
  });

  it('records only whether the WhatsApp Cloud API token is set, never its value', () => {
    const result = parseEnv({ JWT_ACCESS_SECRET: SECRET, WHATSAPP_CLOUD_ACCESS_TOKEN: 'EAAG-secret-value' });
    expect(result).toMatchObject({ ok: true, env: { whatsappCloudTokenConfigured: true } });
    expect(JSON.stringify(result)).not.toContain('EAAG-secret-value');
    expect(parseEnv({ JWT_ACCESS_SECRET: SECRET, WHATSAPP_CLOUD_ACCESS_TOKEN: '   ' })).toMatchObject({ ok: true, env: { whatsappCloudTokenConfigured: false } });
  });

  it('keeps QR linking off by default and seals its sessions with the given 32-byte key', () => {
    const key = Buffer.alloc(32, 7).toString('base64');
    const on = parseEnv({ JWT_ACCESS_SECRET: SECRET, WHATSAPP_WEB_ENABLED: 'true', WHATSAPP_SESSION_KEY: key });
    expect(on.ok).toBe(true);
    if (on.ok) {
      expect(on.env.whatsappWebEnabled).toBe(true);
      expect(on.env.whatsappSessionKey?.equals(Buffer.alloc(32, 7))).toBe(true);
    }
    const short = parseEnv({ JWT_ACCESS_SECRET: SECRET, WHATSAPP_SESSION_KEY: 'c2hvcnQta2V5' });
    expect(short.ok).toBe(false);
    expect(JSON.stringify(short)).not.toContain('c2hvcnQta2V5');
    expect(parseEnv({ JWT_ACCESS_SECRET: SECRET, WHATSAPP_WEB_ENABLED: 'yes' }).ok).toBe(false);
  });

  it('derives the WhatsApp session key from the sign-in secret when none is given', () => {
    const keyOf = (secret: string) => {
      const result = parseEnv({ JWT_ACCESS_SECRET: secret, WHATSAPP_WEB_ENABLED: 'true', WHATSAPP_SESSION_KEY: '' });
      return result.ok ? result.env.whatsappSessionKey : null;
    };
    const key = keyOf(SECRET);
    expect(key).toHaveLength(32);
    // The same after a restart, another for another secret, and never the secret itself.
    expect(keyOf(SECRET)).toEqual(key);
    expect(keyOf(`${SECRET}-other`)).not.toEqual(key);
    expect(key?.equals(Buffer.from(SECRET).subarray(0, 32))).toBe(false);
    // Off: no key is made. A missing sign-in secret is still the only fault named.
    expect(parseEnv({ JWT_ACCESS_SECRET: SECRET })).toMatchObject({ ok: true, env: { whatsappSessionKey: null } });
    expect(parseEnv({ WHATSAPP_WEB_ENABLED: 'true' })).toMatchObject({ ok: false, errors: [expect.stringContaining('JWT_ACCESS_SECRET')] });
  });

  it('accepts a full production config', () => {
    const result = parseEnv({
      NODE_ENV: 'production',
      PORT: '10000',
      CORS_ORIGINS: 'https://arimasgym.com, https://www.arimasgym.com',
      DATABASE_URL: 'postgresql://u:p@h:5432/db',
      JWT_ACCESS_SECRET: SECRET,
      ACCESS_TOKEN_TTL_SECONDS: '600',
      REFRESH_TOKEN_TTL_DAYS: '14',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.env.corsOrigins).toEqual(['https://arimasgym.com', 'https://www.arimasgym.com']);
      expect(result.env.accessTokenTtlSeconds).toBe(600);
      expect(result.env.refreshTokenTtlDays).toBe(14);
    }
  });

  it('reads CORS from the old FRONTEND_DOMAIN name when CORS_ORIGINS is absent', () => {
    expect(parseEnv({ JWT_ACCESS_SECRET: SECRET, FRONTEND_DOMAIN: 'https://arimasgym.com' })).toMatchObject({
      ok: true,
      env: { corsOrigins: ['https://arimasgym.com'] },
    });
  });

  it('keeps member login codes out of production logs', () => {
    const prod = { NODE_ENV: 'production', JWT_ACCESS_SECRET: SECRET };
    expect(parseEnv(prod)).toMatchObject({ ok: true, env: { otpSender: 'disabled' } });
    expect(parseEnv({ ...prod, OTP_SENDER: 'log' }).ok).toBe(false);
  });

  it('rejects a missing or short JWT secret', () => {
    expect(parseEnv({}).ok).toBe(false);
    expect(parseEnv({ JWT_ACCESS_SECRET: 'short' }).ok).toBe(false);
  });

  it('rejects bad values without echoing them', () => {
    const secretUrl = 'mysql://user:topsecret@h/db';
    const result = parseEnv({
      NODE_ENV: 'staging',
      PORT: 'abc',
      CORS_ORIGINS: 'https://a.com/',
      DATABASE_URL: secretUrl,
      JWT_ACCESS_SECRET: 'tiny-secret-value',
      ACCESS_TOKEN_TTL_SECONDS: '5',
      REFRESH_TOKEN_TTL_DAYS: '365',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toHaveLength(7);
      const text = result.errors.join(' ');
      expect(text).not.toContain('topsecret');
      expect(text).not.toContain('tiny-secret-value');
    }
  });
});
