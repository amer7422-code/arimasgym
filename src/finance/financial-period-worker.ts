import 'reflect-metadata';
import { Logger, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { FinancialPeriodAutomationService } from './financial-period-automation.service';
import { FinancialMonthEndFinalizationService } from './financial-month-end-finalization.service';

const logger = new Logger('FinancialPeriodWorker');

function pollInterval(): number {
  const raw = process.env.FINANCIAL_PERIOD_POLL_INTERVAL_MS;
  if (raw === undefined || raw.trim() === '') return 30_000;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 5_000 || value > 300_000) {
    throw new Error('FINANCIAL_PERIOD_POLL_INTERVAL_MS must be an integer between 5000 and 300000');
  }
  return value;
}

/** Dedicated opt-in process. Database branch locks make duplicate worker instances safe. */
export async function runFinancialPeriodWorker(): Promise<void> {
  if (process.env.FINANCIAL_PERIOD_WORKER_ENABLED !== 'true') {
    throw new Error('Financial period worker is disabled; enable it only after operational review');
  }
  const interval = pollInterval();
  let stopping = false;
  let wake: (() => void) | undefined;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    wake?.();
    logger.log(`Received ${signal}; stopping after the current reconciliation`);
  };
  const onTerm = () => stop('SIGTERM');
  const onInt = () => stop('SIGINT');
  process.once('SIGTERM', onTerm);
  process.once('SIGINT', onInt);
  let app: INestApplicationContext | undefined;
  try {
    app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
    const automation = app.get(FinancialPeriodAutomationService);
    const monthEnd = app.get(FinancialMonthEndFinalizationService);
    logger.log(`Financial period worker started; poll interval ${interval}ms`);
    while (!stopping) {
      try {
        const result = await automation.runOnce();
        const finalized = await monthEnd.runOnce();
        if (result.opened || result.closed || finalized.finalized) logger.log(`Finance period reconciliation: ${JSON.stringify({ daily: result, monthEnd: finalized })}`);
      } catch (error) {
        logger.error('Financial period reconciliation failed; will retry next cycle', error instanceof Error ? error.stack : String(error));
      }
      if (!stopping) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => { wake = undefined; resolve(); }, interval);
          wake = () => { clearTimeout(timer); wake = undefined; resolve(); };
        });
      }
    }
  } finally {
    process.removeListener('SIGTERM', onTerm);
    process.removeListener('SIGINT', onInt);
    if (app) await app.close();
    logger.log('Financial period worker stopped');
  }
}

if (require.main === module) {
  runFinancialPeriodWorker().catch((error: unknown) => {
    logger.error('Financial period worker failed to start', error instanceof Error ? error.stack : String(error));
    process.exitCode = 1;
  });
}
