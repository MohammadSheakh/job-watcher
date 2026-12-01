import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@app/database';
import { AnalyticsOverviewQueryDto } from '../dto/analytics-overview-query.dto.js';

export interface CrawlerSummaryMetrics {
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  productiveRuns: number;
  zeroJobSuccessRuns: number;
  totalJobsFound: number;
  totalJobsCreated: number;
  totalJobsUpdated: number;
  uniqueCompaniesAttempted: number;
  uniqueCompaniesWithJobs: number;
  avgDurationMs: number | null;
  p50DurationMs: number | null;
  p90DurationMs: number | null;
  p99DurationMs: number | null;
  telemetryMissingCount: number;
  quarantinedCompanies: number;
}

export interface CrawlerDailyPoint {
  date: string;
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  zeroJobSuccessRuns: number;
  jobsFound: number;
  jobsCreated: number;
  jobsUpdated: number;
  avgDurationMs: number | null;
}

export interface CrawlerEngineRow {
  crawlerType: string;
  totalRuns: number;
  successRuns: number;
  failedRuns: number;
  zeroJobSuccessRuns: number;
  jobsFound: number;
  jobsCreated: number;
  jobsUpdated: number;
  p50DurationMs: number | null;
  p90DurationMs: number | null;
  p99DurationMs: number | null;
}

export interface FailureBucketRow {
  category: string;
  count: number;
}

export interface HttpStatusRow {
  statusLabel: string;
  successCount: number;
  failureCount: number;
  totalCount: number;
}

export interface ActionTakenRow {
  actionTaken: string;
  count: number;
}

export interface RepeatOffenderCompanyRow {
  companyId: string;
  companyName: string;
  recommendedAction: string;
  crawlFailed: boolean;
  crawlFailureCount: number;
  windowFailures: number;
  openJobs: number;
  lastCrawlFailedAt: string | null;
  lastCheckedAt: string | null;
  lastCrawlError: string | null;
}

export interface AdminCrawlerAnalytics {
  generatedAt: string;
  windowDays: number;
  summary: CrawlerSummaryMetrics;
  dailySeries: CrawlerDailyPoint[];
  engines: CrawlerEngineRow[];
  failureTaxonomy: FailureBucketRow[];
  httpStatuses: HttpStatusRow[];
  actionTakenBreakdown: ActionTakenRow[];
  repeatOffenders: RepeatOffenderCompanyRow[];
}

interface RawCrawlerSummaryRow {
  total_runs: number;
  success_runs: number;
  failed_runs: number;
  productive_runs: number;
  zero_job_success_runs: number;
  total_jobs_found: number;
  total_jobs_created: number;
  total_jobs_updated: number;
  unique_companies_attempted: number;
  unique_companies_with_jobs: number;
  avg_duration_ms: number | null;
  p50_duration_ms: number | null;
  p90_duration_ms: number | null;
  p99_duration_ms: number | null;
  telemetry_missing_count: number;
  quarantined_companies: number;
}

interface RawDailyRow {
  day: string;
  total_runs: number;
  success_runs: number;
  failed_runs: number;
  zero_job_success_runs: number;
  jobs_found: number;
  jobs_created: number;
  jobs_updated: number;
  avg_duration_ms: number | null;
}

interface RawEngineRow {
  crawler_type: string;
  total_runs: number;
  success_runs: number;
  failed_runs: number;
  zero_job_success_runs: number;
  jobs_found: number;
  jobs_created: number;
  jobs_updated: number;
  p50_duration_ms: number | null;
  p90_duration_ms: number | null;
  p99_duration_ms: number | null;
}

interface RawFailureBucketRow {
  category: string;
  count: number;
}

interface RawHttpStatusRow {
  status_label: string;
  success_count: number;
  failure_count: number;
  total_count: number;
}

interface RawActionTakenRow {
  action_taken: string;
  count: number;
}

interface RawOffenderRow {
  company_id: string;
  company_name: string;
  recommended_action: string;
  crawl_failed: boolean;
  crawl_failure_count: number;
  window_failures: number;
  open_jobs: number;
  last_crawl_failed_at: Date | null;
  last_checked_at: Date | null;
  last_crawl_error: string | null;
}

function toNullableInt(val: number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num) : null;
}

/**
 * Computes single-pass PostgreSQL telemetry for crawler reliability, yield,
 * HTTP failure taxonomy, latency percentiles, and quarantined repeat offenders.
 */
@Injectable()
export class AdminCrawlerAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCrawlerTelemetry(query: AnalyticsOverviewQueryDto): Promise<AdminCrawlerAnalytics> {
    const windowDays = query.windowDays ?? 30;
    const windowStart =
      windowDays > 0 ? new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000) : null;

    const windowFilter = windowStart
      ? Prisma.sql`cl.checked_at >= ${windowStart}`
      : Prisma.sql`TRUE`;

    const [
      summaryRows,
      dailyRows,
      engineRows,
      failureRows,
      httpRows,
      actionTakenRows,
      offenderRows,
    ] = await Promise.all([
      this.prisma.$queryRaw<RawCrawlerSummaryRow[]>(Prisma.sql`
        WITH log_stats AS (
          SELECT
            COUNT(*)::int AS total_runs,
            COUNT(*) FILTER (WHERE cl.success = true)::int AS success_runs,
            COUNT(*) FILTER (WHERE cl.success = false)::int AS failed_runs,
            COUNT(*) FILTER (WHERE cl.success = true AND cl.jobs_found > 0)::int AS productive_runs,
            COUNT(*) FILTER (WHERE cl.success = true AND cl.jobs_found = 0)::int AS zero_job_success_runs,
            COALESCE(SUM(cl.jobs_found), 0)::int AS total_jobs_found,
            COALESCE(SUM(COALESCE(cl.jobs_created, 0)), 0)::int AS total_jobs_created,
            COALESCE(SUM(COALESCE(cl.jobs_updated, 0)), 0)::int AS total_jobs_updated,
            COUNT(DISTINCT cl.company_id) FILTER (WHERE cl.company_id IS NOT NULL)::int AS unique_companies_attempted,
            COUNT(DISTINCT cl.company_id) FILTER (
              WHERE cl.company_id IS NOT NULL AND cl.success = true AND cl.jobs_found > 0
            )::int AS unique_companies_with_jobs,
            ROUND(AVG(cl.duration_ms))::int AS avg_duration_ms,
            ROUND(
              PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY cl.duration_ms)
              FILTER (WHERE cl.duration_ms IS NOT NULL)
            )::int AS p50_duration_ms,
            ROUND(
              PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY cl.duration_ms)
              FILTER (WHERE cl.duration_ms IS NOT NULL)
            )::int AS p90_duration_ms,
            ROUND(
              PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY cl.duration_ms)
              FILTER (WHERE cl.duration_ms IS NOT NULL)
            )::int AS p99_duration_ms,
            COUNT(*) FILTER (WHERE cl.duration_ms IS NULL OR cl.crawler_type IS NULL)::int AS telemetry_missing_count
          FROM crawl_logs cl
          WHERE ${windowFilter}
        ),
        quarantine AS (
          SELECT COUNT(*)::int AS quarantined_companies
          FROM companies
          WHERE crawl_failed = true
        )
        SELECT ls.*, q.quarantined_companies
        FROM log_stats ls
        CROSS JOIN quarantine q
      `),

      this.prisma.$queryRaw<RawDailyRow[]>(Prisma.sql`
        SELECT *
        FROM (
          SELECT
            TO_CHAR(DATE_TRUNC('day', cl.checked_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
            COUNT(*)::int AS total_runs,
            COUNT(*) FILTER (WHERE cl.success = true)::int AS success_runs,
            COUNT(*) FILTER (WHERE cl.success = false)::int AS failed_runs,
            COUNT(*) FILTER (WHERE cl.success = true AND cl.jobs_found = 0)::int AS zero_job_success_runs,
            COALESCE(SUM(cl.jobs_found), 0)::int AS jobs_found,
            COALESCE(SUM(COALESCE(cl.jobs_created, 0)), 0)::int AS jobs_created,
            COALESCE(SUM(COALESCE(cl.jobs_updated, 0)), 0)::int AS jobs_updated,
            ROUND(AVG(cl.duration_ms))::int AS avg_duration_ms
          FROM crawl_logs cl
          WHERE ${windowFilter}
          GROUP BY 1
          ORDER BY 1 DESC
          LIMIT 90
        ) recent_days
        ORDER BY day ASC
      `),

      this.prisma.$queryRaw<RawEngineRow[]>(Prisma.sql`
        SELECT
          COALESCE(NULLIF(BTRIM(cl.crawler_type), ''), 'Legacy / Unrecorded') AS crawler_type,
          COUNT(*)::int AS total_runs,
          COUNT(*) FILTER (WHERE cl.success = true)::int AS success_runs,
          COUNT(*) FILTER (WHERE cl.success = false)::int AS failed_runs,
          COUNT(*) FILTER (WHERE cl.success = true AND cl.jobs_found = 0)::int AS zero_job_success_runs,
          COALESCE(SUM(cl.jobs_found), 0)::int AS jobs_found,
          COALESCE(SUM(COALESCE(cl.jobs_created, 0)), 0)::int AS jobs_created,
          COALESCE(SUM(COALESCE(cl.jobs_updated, 0)), 0)::int AS jobs_updated,
          ROUND(
            PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY cl.duration_ms)
            FILTER (WHERE cl.duration_ms IS NOT NULL)
          )::int AS p50_duration_ms,
          ROUND(
            PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY cl.duration_ms)
            FILTER (WHERE cl.duration_ms IS NOT NULL)
          )::int AS p90_duration_ms,
          ROUND(
            PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY cl.duration_ms)
            FILTER (WHERE cl.duration_ms IS NOT NULL)
          )::int AS p99_duration_ms
        FROM crawl_logs cl
        WHERE ${windowFilter}
        GROUP BY 1
        ORDER BY total_runs DESC, crawler_type ASC
      `),

      this.prisma.$queryRaw<RawFailureBucketRow[]>(Prisma.sql`
        SELECT
          CASE
            WHEN cl.http_status IN (401, 403)
              OR LOWER(COALESCE(cl.error, '')) ~ '(challenge|captcha|cloudflare|waf|access denied|forbidden|403)'
              THEN 'Bot Challenge / Access Denied (403)'
            WHEN cl.http_status = 429 OR LOWER(COALESCE(cl.error, '')) ~ '(429|rate limit|too many requests)'
              THEN 'Rate Limited (429)'
            WHEN cl.http_status IN (404, 410)
              OR LOWER(COALESCE(cl.error, '')) ~ '(404|410|not found)'
              THEN 'Dead Career URL (404/410)'
            WHEN cl.http_status >= 500
              THEN 'Upstream Server Error (5xx)'
            WHEN LOWER(COALESCE(cl.error, '')) ~ '(timeout|timed out|abort|etimedout)'
              THEN 'Request Timeout'
            WHEN LOWER(COALESCE(cl.error, '')) ~ '(enotfound|econnrefused|econnreset|dns|ssl|tls|certificate|network|ssrf)'
              THEN 'DNS / TLS / Network Error'
            WHEN LOWER(COALESCE(cl.error, '')) ~ '(parse|ingest|html|schema)'
              THEN 'Parser / Ingestion Failure'
            ELSE 'Other / Unclassified Failure'
          END AS category,
          COUNT(*)::int AS count
        FROM crawl_logs cl
        WHERE ${windowFilter}
          AND cl.success = false
        GROUP BY 1
        ORDER BY count DESC, category ASC
      `),

      this.prisma.$queryRaw<RawHttpStatusRow[]>(Prisma.sql`
        SELECT
          COALESCE(cl.http_status::text, 'No HTTP Status') AS status_label,
          COUNT(*) FILTER (WHERE cl.success = true)::int AS success_count,
          COUNT(*) FILTER (WHERE cl.success = false)::int AS failure_count,
          COUNT(*)::int AS total_count
        FROM crawl_logs cl
        WHERE ${windowFilter}
        GROUP BY 1
        ORDER BY total_count DESC, status_label ASC
        LIMIT 12
      `),

      this.prisma.$queryRaw<RawActionTakenRow[]>(Prisma.sql`
        SELECT
          CASE
            WHEN cl.action_taken IS NULL OR BTRIM(cl.action_taken) = '' THEN 'Unrecorded (Legacy)'
            WHEN cl.action_taken LIKE 'MONITOR_READY%' THEN 'MONITOR_READY'
            ELSE BTRIM(cl.action_taken)
          END AS action_taken,
          COUNT(*)::int AS count
        FROM crawl_logs cl
        WHERE ${windowFilter}
        GROUP BY 1
        ORDER BY count DESC, action_taken ASC
        LIMIT 12
      `),

      this.prisma.$queryRaw<RawOffenderRow[]>(Prisma.sql`
        WITH window_fail_counts AS (
          SELECT
            cl.company_id,
            COUNT(*) FILTER (WHERE cl.success = false)::int AS window_failures
          FROM crawl_logs cl
          WHERE ${windowFilter}
            AND cl.company_id IS NOT NULL
          GROUP BY cl.company_id
        ),
        open_job_counts AS (
          SELECT
            j.company_id,
            COUNT(*) FILTER (WHERE j.status = 'OPEN')::int AS open_jobs
          FROM jobs j
          GROUP BY j.company_id
        )
        SELECT
          c.id AS company_id,
          c.name AS company_name,
          COALESCE(NULLIF(BTRIM(c.recommended_action), ''), 'UNASSIGNED') AS recommended_action,
          c.crawl_failed,
          c.crawl_failure_count,
          COALESCE(wfc.window_failures, 0)::int AS window_failures,
          COALESCE(ojc.open_jobs, 0)::int AS open_jobs,
          c.last_crawl_failed_at,
          c.last_checked_at,
          LEFT(c.last_crawl_error, 200) AS last_crawl_error
        FROM companies c
        LEFT JOIN window_fail_counts wfc ON wfc.company_id = c.id
        LEFT JOIN open_job_counts ojc ON ojc.company_id = c.id
        WHERE c.crawl_failed = true
           OR c.crawl_failure_count > 0
           OR COALESCE(wfc.window_failures, 0) > 0
        ORDER BY c.crawl_failed DESC, c.crawl_failure_count DESC, COALESCE(wfc.window_failures, 0) DESC, c.name ASC
        LIMIT 15
      `),
    ]);

    const s = summaryRows[0];

    const summary: CrawlerSummaryMetrics = {
      totalRuns: Number(s?.total_runs ?? 0),
      successRuns: Number(s?.success_runs ?? 0),
      failedRuns: Number(s?.failed_runs ?? 0),
      productiveRuns: Number(s?.productive_runs ?? 0),
      zeroJobSuccessRuns: Number(s?.zero_job_success_runs ?? 0),
      totalJobsFound: Number(s?.total_jobs_found ?? 0),
      totalJobsCreated: Number(s?.total_jobs_created ?? 0),
      totalJobsUpdated: Number(s?.total_jobs_updated ?? 0),
      uniqueCompaniesAttempted: Number(s?.unique_companies_attempted ?? 0),
      uniqueCompaniesWithJobs: Number(s?.unique_companies_with_jobs ?? 0),
      avgDurationMs: toNullableInt(s?.avg_duration_ms),
      p50DurationMs: toNullableInt(s?.p50_duration_ms),
      p90DurationMs: toNullableInt(s?.p90_duration_ms),
      p99DurationMs: toNullableInt(s?.p99_duration_ms),
      telemetryMissingCount: Number(s?.telemetry_missing_count ?? 0),
      quarantinedCompanies: Number(s?.quarantined_companies ?? 0),
    };

    return {
      generatedAt: new Date().toISOString(),
      windowDays,
      summary,
      dailySeries: dailyRows.map((r) => ({
        date: r.day,
        totalRuns: Number(r.total_runs),
        successRuns: Number(r.success_runs),
        failedRuns: Number(r.failed_runs),
        zeroJobSuccessRuns: Number(r.zero_job_success_runs),
        jobsFound: Number(r.jobs_found),
        jobsCreated: Number(r.jobs_created),
        jobsUpdated: Number(r.jobs_updated),
        avgDurationMs: toNullableInt(r.avg_duration_ms),
      })),
      engines: engineRows.map((r) => ({
        crawlerType: r.crawler_type,
        totalRuns: Number(r.total_runs),
        successRuns: Number(r.success_runs),
        failedRuns: Number(r.failed_runs),
        zeroJobSuccessRuns: Number(r.zero_job_success_runs),
        jobsFound: Number(r.jobs_found),
        jobsCreated: Number(r.jobs_created),
        jobsUpdated: Number(r.jobs_updated),
        p50DurationMs: toNullableInt(r.p50_duration_ms),
        p90DurationMs: toNullableInt(r.p90_duration_ms),
        p99DurationMs: toNullableInt(r.p99_duration_ms),
      })),
      failureTaxonomy: failureRows.map((r) => ({
        category: r.category,
        count: Number(r.count),
      })),
      httpStatuses: httpRows.map((r) => ({
        statusLabel: r.status_label,
        successCount: Number(r.success_count),
        failureCount: Number(r.failure_count),
        totalCount: Number(r.total_count),
      })),
      actionTakenBreakdown: actionTakenRows.map((r) => ({
        actionTaken: r.action_taken,
        count: Number(r.count),
      })),
      repeatOffenders: offenderRows.map((r) => ({
        companyId: r.company_id,
        companyName: r.company_name,
        recommendedAction: r.recommended_action,
        crawlFailed: Boolean(r.crawl_failed),
        crawlFailureCount: Number(r.crawl_failure_count),
        windowFailures: Number(r.window_failures),
        openJobs: Number(r.open_jobs),
        lastCrawlFailedAt: r.last_crawl_failed_at ? r.last_crawl_failed_at.toISOString() : null,
        lastCheckedAt: r.last_checked_at ? r.last_checked_at.toISOString() : null,
        lastCrawlError: r.last_crawl_error,
      })),
    };
  }
}

