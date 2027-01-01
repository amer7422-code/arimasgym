import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from './env';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { settingErrors } = require('../../scripts/check-settings.cjs') as {
  settingErrors: (env: Record<string, string | undefined>, parse: typeof parseEnv) => string[];
};

const good = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://a:b@host/db', JWT_ACCESS_SECRET: 'x'.repeat(32) };

describe('settings check before the migrations', () => {
  it('passes settings the server would start with, WhatsApp off and its key empty', () => {
    expect(settingErrors(good, parseEnv)).toEqual([]);
    expect(settingErrors({ ...good, WHATSAPP_WEB_ENABLED: 'false', WHATSAPP_SESSION_KEY: '' }, parseEnv)).toEqual([]);
  });

  it('names a wrong WhatsApp key without repeating it', () => {
    const errors = settingErrors({ ...good, WHATSAPP_WEB_ENABLED: 'true', WHATSAPP_SESSION_KEY: 'my-own-words' }, parseEnv);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('WHATSAPP_SESSION_KEY');
    expect(errors[0]).not.toContain('my-own-words');
  });

  it('runs before the migrations when the server starts on the host', () => {
    const scripts = (JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['start:prod']).toBe('node scripts/check-settings.cjs && node scripts/migrate-deploy.cjs && node dist/main');
  });
});
