import { parseEnv } from './env';

describe('parseEnv', () => {
  it('boots with defaults and no database configured', () => {
    const result = parseEnv({});
    expect(result).toEqual({
      ok: true,
      env: { nodeEnv: 'development', port: 3000, corsOrigins: [], databaseConfigured: false },
    });
  });

  it('accepts a full production config', () => {
    const result = parseEnv({
      NODE_ENV: 'production',
      PORT: '10000',
      CORS_ORIGINS: 'https://arimasgym.com, https://www.arimasgym.com',
      DATABASE_URL: 'postgresql://u:p@h:5432/db',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.env.corsOrigins).toEqual(['https://arimasgym.com', 'https://www.arimasgym.com']);
      expect(result.env.databaseConfigured).toBe(true);
    }
  });

  it('rejects bad values without echoing them', () => {
    const secret = 'mysql://user:topsecret@h/db';
    const result = parseEnv({ NODE_ENV: 'staging', PORT: 'abc', CORS_ORIGINS: 'https://a.com/', DATABASE_URL: secret });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toHaveLength(4);
      expect(result.errors.join(' ')).not.toContain('topsecret');
    }
  });
});
