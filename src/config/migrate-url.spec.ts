// eslint-disable-next-line @typescript-eslint/no-require-imports
const { migrationUrl } = require('../../scripts/migrate-deploy.cjs') as {
  migrationUrl: (env: Record<string, string | undefined>) => { url: string | undefined; source: string };
};

describe('migration connection URL', () => {
  const pooled = 'postgresql://app:secret@ep-plain-base-123-pooler.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=require';

  it('prefers DIRECT_URL when set', () => {
    expect(migrationUrl({ DIRECT_URL: 'postgresql://d@direct.example/db', DATABASE_URL: pooled })).toEqual({
      url: 'postgresql://d@direct.example/db',
      source: 'DIRECT_URL',
    });
  });

  it('turns a Neon pooler host into the direct host and keeps everything else', () => {
    const r = migrationUrl({ DATABASE_URL: pooled });
    expect(r.source).toBe('DATABASE_URL (Neon direct host)');
    const u = new URL(r.url as string);
    expect(u.hostname).toBe('ep-plain-base-123.c-9.eu-central-1.aws.neon.tech');
    expect(u.username).toBe('app');
    expect(u.password).toBe('secret');
    expect(u.pathname).toBe('/neondb');
    expect(u.searchParams.get('sslmode')).toBe('require');
  });

  it('leaves non-Neon and already-direct URLs unchanged', () => {
    const local = 'postgresql://postgres@localhost:5433/gym_ci';
    expect(migrationUrl({ DATABASE_URL: local })).toEqual({ url: local, source: 'DATABASE_URL' });
    const direct = 'postgresql://app:s@ep-plain-base-123.c-9.eu-central-1.aws.neon.tech/neondb';
    expect(migrationUrl({ DATABASE_URL: direct })).toEqual({ url: direct, source: 'DATABASE_URL' });
    const other = 'postgresql://a:b@my-pooler.example.com/db';
    expect(migrationUrl({ DATABASE_URL: other })).toEqual({ url: other, source: 'DATABASE_URL' });
  });

  it('reports a missing DATABASE_URL', () => {
    expect(migrationUrl({})).toEqual({ url: undefined, source: 'none' });
  });
});
