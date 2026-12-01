import 'dotenv/config';
import { crawlGeneric } from '../src/crawler/generic.js';
import { resolveCareerUrl } from '../src/crawler/source-overrides.js';
import { closeDb } from '../src/db.js';
import {
  countSkippedFailedCompaniesForDailyCrawl,
  getCompaniesForDailyCrawl,
  markCompanyCrawlFailure,
  markCompanyCrawlSuccess,
} from '../src/repositories/companies.js';
import { recordCrawlLog } from '../src/repositories/crawl-logs.js';
import { reconcileCompanyJobs, upsertJob } from '../src/repositories/jobs.js';

const args = process.argv.slice(2).filter((arg) => arg !== '--');
if (args.includes('--help') || args.includes('-h')) {
  console.log(
    [
      'Usage:',
      '  pnpm run crawl:daily        Crawl active MONITOR_READY companies (skips companies marked crawl_failed = true)',
      '  pnpm run crawl-with-failed  Crawl all active MONITOR_READY companies including previously failed ones',
    ].join('\n'),
  );
  process.exit(0);
}

const supportedFlags = new Set(['--with-failed']);
const unknownArgs = args.filter((arg) => !supportedFlags.has(arg));
if (unknownArgs.length > 0) {
  throw new Error(`Unsupported arguments: ${unknownArgs.join(', ')}. Use --help.`);
}

const includeFailed =
  args.includes('--with-failed') ||
  ['1', 'true', 'yes', 'on'].includes((process.env.CRAWL_INCLUDE_FAILED ?? '').toLowerCase());

const limit = process.env.CRAWL_LIMIT ? Number(process.env.CRAWL_LIMIT) : undefined;
const delayMs = Number(process.env.CRAWL_DELAY_MS ?? 750);

const stats = {
  companies: 0,
  skippedFailed: 0,
  includeFailed,
  successful: 0,
  failed: 0,
  jobsDetected: 0,
  jobsInserted: 0,
  jobsUpdated: 0,
  jobsClosed: 0,
};

try {
  if (!includeFailed) {
    stats.skippedFailed = await countSkippedFailedCompaniesForDailyCrawl();
  }
  const companies = await getCompaniesForDailyCrawl(limit, { includeFailed });
  stats.companies = companies.length;

  for (const company of companies) {
    try {
      const checkedAt = new Date();
      const resolvedCareerUrl = resolveCareerUrl(company.id, company.careerUrl);
      const result = await crawlGeneric(company.id, resolvedCareerUrl);
      let inserted = 0;
      let updated = 0;
      const touchedIds = new Set<number>();

      for (const job of result.jobs) {
        const saved = await upsertJob(job, {
          websiteUrl: company.websiteUrl,
          careerUrl: resolvedCareerUrl,
        });
        if (touchedIds.has(saved.id)) continue;
        touchedIds.add(saved.id);
        if (saved.inserted) inserted += 1;
        else updated += 1;
      }

      const closed = await reconcileCompanyJobs(
        company.id,
        company.lastCheckedAt,
        checkedAt,
        result.noOpeningsSignal,
      );

      await markCompanyCrawlSuccess(company.id);
      await recordCrawlLog({
        companyId: company.id,
        success: true,
        jobsFound: result.jobs.length,
        httpStatus: result.httpStatus,
        durationMs: result.durationMs,
        crawlerType: result.crawlerType,
        jobsCreated: inserted,
        jobsUpdated: updated + closed,
        actionTaken: closed > 0 ? `MONITOR_READY (${closed} closed)` : 'MONITOR_READY',
      });

      stats.successful += 1;
      stats.jobsDetected += result.jobs.length;
      stats.jobsInserted += inserted;
      stats.jobsUpdated += updated;
      stats.jobsClosed += closed;

      console.log(
        JSON.stringify({
          companyId: company.id,
          company: company.name,
          careerUrl: resolvedCareerUrl,
          finalUrl: result.finalUrl,
          crawlerType: result.crawlerType,
          jobsFound: result.jobs.length,
          inserted,
          updated,
          closed,
          noOpeningsSignal: result.noOpeningsSignal,
          pageHash: result.pageHash.slice(0, 12),
        }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      stats.failed += 1;
      await markCompanyCrawlFailure(company.id, message).catch(() => undefined);
      await recordCrawlLog({
        companyId: company.id,
        success: false,
        jobsFound: 0,
        error: message,
      }).catch(() => undefined);
      console.error(
        JSON.stringify({ companyId: company.id, company: company.name, error: message }),
      );
    }

    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  console.log(JSON.stringify({ summary: stats }, null, 2));
} finally {
  await closeDb();
}
