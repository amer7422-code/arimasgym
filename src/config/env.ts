export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  corsOrigins: string[];
  databaseConfigured: boolean;
  jwtAccessSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  otpSender: 'disabled' | 'log' | 'memory';
  whatsappCloudTokenConfigured: boolean;
}

export type EnvResult =
  | { ok: true; env: AppEnv }
  | { ok: false; errors: string[] };

const NODE_ENVS = ['development', 'test', 'production'] as const;
const MIN_SECRET_LENGTH = 32;

function intInRange(raw: string, min: number, max: number): number | null {
  const value = Number(raw);
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

// Reads only what the app needs and never echoes values back,
// so error messages are safe to log. DATABASE_URL is not required to boot:
// /health/live works without it and /health/ready reports it.
export function parseEnv(source: Record<string, string | undefined>): EnvResult {
  const errors: string[] = [];

  const rawNodeEnv = source.NODE_ENV ?? 'development';
  const nodeEnv = NODE_ENVS.find((value) => value === rawNodeEnv);
  if (!nodeEnv) errors.push('NODE_ENV must be development, test or production');

  const port = intInRange(source.PORT ?? '3000', 1, 65535);
  if (port === null) errors.push('PORT must be an integer between 1 and 65535');

  // FRONTEND_DOMAIN is the name the old v1 settings used; CORS_ORIGINS wins when both exist.
  const corsOrigins = (source.CORS_ORIGINS ?? source.FRONTEND_DOMAIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  if (corsOrigins.some((origin) => !/^https?:\/\/[^/\s]+$/.test(origin))) {
    errors.push('CORS_ORIGINS entries must look like https://host with no path or trailing slash');
  }

  const databaseUrl = source.DATABASE_URL ?? '';
  const databaseConfigured = databaseUrl.length > 0;
  if (databaseConfigured && !/^postgres(ql)?:\/\//.test(databaseUrl)) {
    errors.push('DATABASE_URL must be a postgresql:// connection string');
  }

  const jwtAccessSecret = source.JWT_ACCESS_SECRET ?? '';
  if (jwtAccessSecret.length < MIN_SECRET_LENGTH) {
    errors.push(`JWT_ACCESS_SECRET is required and must be at least ${MIN_SECRET_LENGTH} characters`);
  }

  const accessTokenTtlSeconds = intInRange(source.ACCESS_TOKEN_TTL_SECONDS ?? '900', 60, 3600);
  if (accessTokenTtlSeconds === null) errors.push('ACCESS_TOKEN_TTL_SECONDS must be an integer between 60 and 3600');

  const refreshTokenTtlDays = intInRange(source.REFRESH_TOKEN_TTL_DAYS ?? '30', 1, 90);
  if (refreshTokenTtlDays === null) errors.push('REFRESH_TOKEN_TTL_DAYS must be an integer between 1 and 90');

  // Member login codes: disabled until an SMS/WhatsApp provider is wired in.
  // 'log' prints codes to the server log and is refused in production.
  const defaultSender = nodeEnv === 'test' ? 'memory' : nodeEnv === 'development' ? 'log' : 'disabled';
  const otpSender = (source.OTP_SENDER ?? defaultSender) as AppEnv['otpSender'];
  if (!['disabled', 'log', 'memory'].includes(otpSender)) errors.push('OTP_SENDER must be disabled, log or memory');
  else if (nodeEnv === 'production' && otpSender !== 'disabled') errors.push('OTP_SENDER log/memory is not allowed in production');

  // WA-001: the WhatsApp Cloud API access token. Only whether it is set is kept; the value is never read
  // into the app config, stored, logged or returned. Nothing sends messages yet.
  const whatsappCloudTokenConfigured = (source.WHATSAPP_CLOUD_ACCESS_TOKEN ?? '').trim().length > 0;

  if (errors.length > 0 || !nodeEnv || port === null || accessTokenTtlSeconds === null || refreshTokenTtlDays === null) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    env: { nodeEnv, port, corsOrigins, databaseConfigured, jwtAccessSecret, accessTokenTtlSeconds, refreshTokenTtlDays, otpSender, whatsappCloudTokenConfigured },
  };
}
