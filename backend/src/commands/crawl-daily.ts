import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';

/** Run once for a scheduler; help never initializes providers or opens a database connection. */
async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  if (args.includes('--help') || args.includes('-h')) {
    console.log(
      [
        'Usage:',
        '  pnpm crawl:daily        Crawls active MONITOR_READY companies (skips crawl_failed = true) and writes jobs/logs to DATABASE_URL.',
        '  pnpm crawl-with-failed  Crawls all active MONITOR_READY companies including those marked crawl_failed = true.',
        'Run after pnpm build. External scheduler owns the 06:15 Asia/Dhaka trigger.',
      ].join('\n'),
    );
    return;
  }

  const supportedFlags = new Set(['--with-failed']);
  const unknownArgs = args.filter((arg) => !supportedFlags.has(arg));
  if (unknownArgs.length > 0) {
    throw new Error(`Unsupported arguments: ${unknownArgs.join(', ')}. Use --help.`);
  }

  const includeFailed =
    args.includes('--with-failed') ||
    ['1', 'true', 'yes', 'on'].includes((process.env.CRAWL_INCLUDE_FAILED ?? '').toLowerCase());

  const { CrawlWorkerModule } = await import('./crawl-worker.module.js');
  const { DailyCrawlService } =
    await import('../features/job-crawling/services/daily-crawl.service.js');
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    const app = await NestFactory.createApplicationContext(CrawlWorkerModule, {
      logger: ['log', 'warn'],
      abortOnError: false,
    });
    try {
      const summary = await app.get(DailyCrawlService).run(controller.signal, { includeFailed });
      console.log(JSON.stringify(summary));
      if (summary.failed > 0 || summary.status === 'stopped') process.exitCode = 1;
    } finally {
      await app.close();
    }
  } finally {
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}

void main().catch(() => {
  console.error('Daily crawl failed. Check database connectivity and crawler configuration.');
  process.exitCode = 1;
});
