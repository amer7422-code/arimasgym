export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  corsOrigins: string[];
  databaseConfigured: boolean;
}

export type EnvResult =
  | { ok: true; env: AppEnv }
  | { ok: false; errors: string[] };

const NODE_ENVS = ['development', 'test', 'production'] as const;

// Reads only what the app needs and never echoes values back,
// so error messages are safe to log. DATABASE_URL is not required to boot:
// /health/live works without it and /health/ready reports it.
export function parseEnv(source: Record<string, string | undefined>): EnvResult {
  const errors: string[] = [];

  const rawNodeEnv = source.NODE_ENV ?? 'development';
  const nodeEnv = NODE_ENVS.find((value) => value === rawNodeEnv);
  if (!nodeEnv) errors.push('NODE_ENV must be development, test or production');

  const rawPort = source.PORT ?? '3000';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be an integer between 1 and 65535');
  }

  const corsOrigins = (source.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  for (const origin of corsOrigins) {
    if (!/^https?:\/\/[^/\s]+$/.test(origin)) {
      errors.push('CORS_ORIGINS entries must look like https://host with no path or trailing slash');
      break;
    }
  }

  const databaseUrl = source.DATABASE_URL ?? '';
  const databaseConfigured = databaseUrl.length > 0;
  if (databaseConfigured && !/^postgres(ql)?:\/\//.test(databaseUrl)) {
    errors.push('DATABASE_URL must be a postgresql:// connection string');
  }

  if (errors.length > 0 || !nodeEnv) return { ok: false, errors };
  return { ok: true, env: { nodeEnv, port, corsOrigins, databaseConfigured } };
}
