import { Global, Module } from '@nestjs/common';
import { parseEnv, type AppEnv } from './env';

export const APP_ENV = Symbol('APP_ENV');

@Global()
@Module({
  providers: [
    {
      provide: APP_ENV,
      useFactory: (): AppEnv => {
        const parsed = parseEnv(process.env);
        if (!parsed.ok) throw new Error(`Invalid environment: ${parsed.errors.join('; ')}`);
        return parsed.env;
      },
    },
  ],
  exports: [APP_ENV],
})
export class EnvModule {}
