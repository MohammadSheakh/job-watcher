import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@app/database';
import { AnalyticsOverviewQueryDto } from '../dto/analytics-overview-query.dto.js';

export interface AnalyticsSummaryMetrics {
  totalCompanies: number;
  approvedCompanies: number;
  pendingCompanies: number;
  rejectedCompanies: number;
  activeCompanies: number;
  monitorReadyCompanies: number;
  monitorReadyHealthy: number;
  monitorReadyQuarantined: number;
  monitorReadyWithOpenJobs: number;
  neverCrawledMonitorReady: number;
  companiesOtherOnlyOrUncategorized: number;
  totalJobs: number;
  openJobs: number;
  closedJobs: number;
  staleOpenJobs7d: number;
  staleOpenJobs14d: number;
  expiredDeadlineOpenJobs: number;
  missingDeadlineOpenJobs: number;
  missingApplicationUrlOpenJobs: number;
  openJobsWithDirectCategory: number;
  openJobsCompanyInheritedOnly: number;
  openJobsUncategorized: number;
  windowCrawlRuns: number;
  windowCrawlSuccess: number;
  windowCrawlFailures: number;
  windowUniqueCompaniesCrawled: number;
  windowZeroJobSuccessRuns: number;
}

export interface ActionPipelineRow {
  action: string;
  totalCompanies: number;
  activeCompanies: number;
  approvedCompanies: number;
  pendingCompanies: number;
  crawlFailedCompanies: number;
  needsManualReview: number;
  needsEnrichment: number;
  neverCrawled: number;
  companiesWithOpenJobs: number;
  openJobs: number;
  closedJobs: number;
}

export interface HygieneAuditRow {
  key: string;
  label: string;
  group: 'readiness' | 'risk';
  count: number;
  total: number;
  ratePct: number;
  filterHref: string;
}

export interface ConcentrationCompanyRow {
  companyId: string;
  companyName: string;
  recommendedAction: string;
  crawlFailed: boolean;
  openJobs: number;
  closedJobs: number;
  shareOfOpenJobsPct: number;
  cumulativeSharePct: number;
  lastCheckedAt: string | null;
}

export interface HiringConcentrationMetrics {
  companiesWithOpenJobs: number;
  zeroOpenJobMonitorReadyCount: number;
  top5SharePct: number;
  top10SharePct: number;
  topCompanies: ConcentrationCompanyRow[];
}

export interface WorkModeDistributionRow {
  workMode: string;
  openJobs: number;
  closedJobs: number;
  totalJobs: number;
}

export interface JobCompletenessMetrics {
  openJobsWithSkills: number;
  openJobsWithExperience: number;
  openJobsWithLocation: number;
  openJobsWithDeadline: number;
  openJobsWithApplicationUrl: number;
  openJobsWithWorkMode: number;
  workModes: WorkModeDistributionRow[];
}

export interface AdminAnalyticsOverview {
  generatedAt: string;
  windowDays: number;
  summary: AnalyticsSummaryMetrics;
  actionPipeline: ActionPipelineRow[];
  companyHygiene: HygieneAuditRow[];
  hiringConcentration: HiringConcentrationMetrics;
  jobReadiness: JobCompletenessMetrics;
}

interface RawSummaryRow {
  total_companies: number;
  approved_companies: number;
  pending_companies: number;
  rejected_companies: number;
  active_companies: number;
  monitor_ready_companies: number;
  monitor_ready_healthy: number;
  monitor_ready_quarantined: number;
  monitor_ready_with_open_jobs: number;
  never_crawled_monitor_ready: number;
  companies_other_only_or_uncategorized: number;
  total_jobs: number;
  open_jobs: number;
  closed_jobs: number;
  stale_open_jobs_7d: number;
  stale_open_jobs_14d: number;
  expired_deadline_open_jobs: number;
  missing_deadline_open_jobs: number;
  missing_application_url_open_jobs: number;
  open_jobs_with_direct_category: number;
  open_jobs_company_inherited_only: number;
  open_jobs_uncategorized: number;
  window_crawl_runs: number;
  window_crawl_success: number;
  window_crawl_failures: number;
  window_unique_companies_crawled: number;
  window_zero_job_success_runs: number;
}

interface RawActionRow {
  action: string;
  total_companies: number;
  active_companies: number;
  approved_companies: number;
  pending_companies: number;
  crawl_failed_companies: number;
  needs_manual_review: number;
  needs_enrichment: number;
  never_crawled: number;
  companies_with_open_jobs: number;
  open_jobs: number;
  closed_jobs: number;
}

interface RawHygieneRow {
  total_companies: number;
  has_website_url: number;
  has_career_url: number;
  has_linkedin_url: number;
  has_email: number;
  has_location: number;
  has_tech_stack: number;
  has_meaningful_category: number;
  ever_crawled: number;
  pending_approval: number;
  needs_manual_review: number;
  needs_enrichment: number;
  crawl_failed: number;
}

interface RawConcentrationRow {
  company_id: string;
  company_name: string;
  recommended_action: string;
  crawl_failed: boolean;
  open_jobs: number;
  closed_jobs: number;
  last_checked_at: Date | null;
}

interface RawJobQualityRow {
  open_with_skills: number;
  open_with_experience: number;
  open_with_location: number;
  open_with_deadline: number;
  open_with_application_url: number;
  open_with_work_mode: number;
}

interface RawWorkModeRow {
  work_mode: string;
  open_jobs: number;
  closed_jobs: number;
  total_jobs: number;
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

/**
 * Computes single-pass PostgreSQL analytics aggregations for the admin analytics suite.
 * Raw SQL is used intentionally so multi-table FILTER aggregations and CTE attribution
 * execute in bounded round-trips without loading entity rows into application memory.
 */
@Injectable()
export class AdminAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(query: AnalyticsOverviewQueryDto): Promise<AdminAnalyticsOverview> {
    const windowDays = query.windowDays ?? 30;
    const windowStart =
      windowDays > 0 ? new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000) : null;

    const crawlWindowFilter = windowStart
      ? Prisma.sql`cl.checked_at >= ${windowStart}`
      : Prisma.sql`TRUE`;

    const [summaryRows, actionRows, hygieneRows, concentrationRows, jobQualityRows, workModeRows] =
      await Promise.all([
        this.prisma.$queryRaw<RawSummaryRow[]>(Prisma.sql`
        WITH company_open_jobs AS (
          SELECT company_id, COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open_count
          FROM jobs
          GROUP BY company_id
        ),
        company_meaningful_cats AS (
          SELECT DISTINCT cc.company_id
          FROM company_categories cc
          JOIN categories cat ON cat.id = cc.category_id
          WHERE LOWER(cat.name) <> 'other'
        ),
        job_meaningful_cats AS (
          SELECT DISTINCT jc.job_id
          FROM job_categories jc
          JOIN categories cat ON cat.id = jc.category_id
          WHERE LOWER(cat.name) <> 'other'
        ),
        company_stats AS (
          SELECT
            COUNT(*)::int AS total_companies,
            COUNT(*) FILTER (WHERE c.approval_status = 'APPROVED')::int AS approved_companies,
            COUNT(*) FILTER (WHERE c.approval_status = 'PENDING')::int AS pending_companies,
            COUNT(*) FILTER (WHERE c.approval_status = 'REJECTED')::int AS rejected_companies,
            COUNT(*) FILTER (WHERE c.active = true)::int AS active_companies,
            COUNT(*) FILTER (
              WHERE c.active = true
                AND c.approval_status = 'APPROVED'
                AND c.recommended_action = 'MONITOR_READY'
                AND c.career_url IS NOT NULL
                AND BTRIM(c.career_url) <> ''
            )::int AS monitor_ready_companies,
            COUNT(*) FILTER (
              WHERE c.active = true
                AND c.approval_status = 'APPROVED'
                AND c.recommended_action = 'MONITOR_READY'
                AND c.career_url IS NOT NULL
                AND BTRIM(c.career_url) <> ''
                AND c.crawl_failed = false
            )::int AS monitor_ready_healthy,
            COUNT(*) FILTER (
              WHERE c.active = true
                AND c.recommended_action = 'MONITOR_READY'
                AND c.crawl_failed = true
            )::int AS monitor_ready_quarantined,
            COUNT(*) FILTER (
              WHERE c.active = true
                AND c.approval_status = 'APPROVED'
                AND c.recommended_action = 'MONITOR_READY'
                AND c.career_url IS NOT NULL
                AND BTRIM(c.career_url) <> ''
                AND COALESCE(coj.open_count, 0) > 0
            )::int AS monitor_ready_with_open_jobs,
            COUNT(*) FILTER (
              WHERE c.active = true
                AND c.approval_status = 'APPROVED'
                AND c.recommended_action = 'MONITOR_READY'
                AND c.career_url IS NOT NULL
                AND BTRIM(c.career_url) <> ''
                AND c.last_checked_at IS NULL
            )::int AS never_crawled_monitor_ready,
            COUNT(*) FILTER (WHERE cmc.company_id IS NULL)::int AS companies_other_only_or_uncategorized
          FROM companies c
          LEFT JOIN company_open_jobs coj ON coj.company_id = c.id
          LEFT JOIN company_meaningful_cats cmc ON cmc.company_id = c.id
        ),
        job_stats AS (
          SELECT
            COUNT(*)::int AS total_jobs,
            COUNT(*) FILTER (WHERE j.status = 'OPEN')::int AS open_jobs,
            COUNT(*) FILTER (WHERE j.status = 'CLOSED')::int AS closed_jobs,
            COUNT(*) FILTER (
              WHERE j.status = 'OPEN' AND j.last_seen_at < NOW() - INTERVAL '7 days'
            )::int AS stale_open_jobs_7d,
            COUNT(*) FILTER (
              WHERE j.status = 'OPEN' AND j.last_seen_at < NOW() - INTERVAL '14 days'
            )::int AS stale_open_jobs_14d,
            COUNT(*) FILTER (
              WHERE j.status = 'OPEN'
                AND j.application_deadline IS NOT NULL
                AND j.application_deadline < NOW()
            )::int AS expired_deadline_open_jobs,
            COUNT(*) FILTER (
              WHERE j.status = 'OPEN' AND j.application_deadline IS NULL
            )::int AS missing_deadline_open_jobs,
            COUNT(*) FILTER (
              WHERE j.status = 'OPEN'
                AND (j.application_url IS NULL OR BTRIM(j.application_url) = '')
            )::int AS missing_application_url_open_jobs,
            COUNT(*) FILTER (
              WHERE j.status = 'OPEN' AND jmc.job_id IS NOT NULL
            )::int AS open_jobs_with_direct_category,
            COUNT(*) FILTER (
              WHERE j.status = 'OPEN' AND jmc.job_id IS NULL AND cmc.company_id IS NOT NULL
            )::int AS open_jobs_company_inherited_only,
            COUNT(*) FILTER (
              WHERE j.status = 'OPEN' AND jmc.job_id IS NULL AND cmc.company_id IS NULL
            )::int AS open_jobs_uncategorized
          FROM jobs j
          LEFT JOIN job_meaningful_cats jmc ON jmc.job_id = j.id
          LEFT JOIN company_meaningful_cats cmc ON cmc.company_id = j.company_id
        ),
        crawl_stats AS (
          SELECT
            COUNT(*)::int AS window_crawl_runs,
            COUNT(*) FILTER (WHERE cl.success = true)::int AS window_crawl_success,
            COUNT(*) FILTER (WHERE cl.success = false)::int AS window_crawl_failures,
            COUNT(DISTINCT cl.company_id) FILTER (WHERE cl.company_id IS NOT NULL)::int AS window_unique_companies_crawled,
            COUNT(*) FILTER (WHERE cl.success = true AND cl.jobs_found = 0)::int AS window_zero_job_success_runs
          FROM crawl_logs cl
          WHERE ${crawlWindowFilter}
        )
        SELECT
          cs.*,
          js.*,
          crs.*
        FROM company_stats cs
        CROSS JOIN job_stats js
        CROSS JOIN crawl_stats crs
      `),

        this.prisma.$queryRaw<RawActionRow[]>(Prisma.sql`
        WITH company_job_counts AS (
          SELECT
            company_id,
            COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open_jobs,
            COUNT(*) FILTER (WHERE status = 'CLOSED')::int AS closed_jobs
          FROM jobs
          GROUP BY company_id
        )
        SELECT
          COALESCE(NULLIF(BTRIM(c.recommended_action), ''), 'UNASSIGNED') AS action,
          COUNT(*)::int AS total_companies,
          COUNT(*) FILTER (WHERE c.active = true)::int AS active_companies,
          COUNT(*) FILTER (WHERE c.approval_status = 'APPROVED')::int AS approved_companies,
          COUNT(*) FILTER (WHERE c.approval_status = 'PENDING')::int AS pending_companies,
          COUNT(*) FILTER (WHERE c.crawl_failed = true)::int AS crawl_failed_companies,
          COUNT(*) FILTER (WHERE c.needs_manual_review = true)::int AS needs_manual_review,
          COUNT(*) FILTER (WHERE c.needs_enrichment = true)::int AS needs_enrichment,
          COUNT(*) FILTER (WHERE c.last_checked_at IS NULL)::int AS never_crawled,
          COUNT(*) FILTER (WHERE COALESCE(cjc.open_jobs, 0) > 0)::int AS companies_with_open_jobs,
          COALESCE(SUM(cjc.open_jobs), 0)::int AS open_jobs,
          COALESCE(SUM(cjc.closed_jobs), 0)::int AS closed_jobs
        FROM companies c
        LEFT JOIN company_job_counts cjc ON cjc.company_id = c.id
        GROUP BY COALESCE(NULLIF(BTRIM(c.recommended_action), ''), 'UNASSIGNED')
        ORDER BY total_companies DESC, action ASC
      `),

        this.prisma.$queryRaw<RawHygieneRow[]>(Prisma.sql`
        WITH company_meaningful_cats AS (
          SELECT DISTINCT cc.company_id
          FROM company_categories cc
          JOIN categories cat ON cat.id = cc.category_id
          WHERE LOWER(cat.name) <> 'other'
        )
        SELECT
          COUNT(*)::int AS total_companies,
          COUNT(*) FILTER (
            WHERE c.website_url IS NOT NULL AND BTRIM(c.website_url) <> ''
          )::int AS has_website_url,
          COUNT(*) FILTER (
            WHERE c.career_url IS NOT NULL AND BTRIM(c.career_url) <> ''
          )::int AS has_career_url,
          COUNT(*) FILTER (
            WHERE c.linkedin_url IS NOT NULL AND BTRIM(c.linkedin_url) <> ''
          )::int AS has_linkedin_url,
          COUNT(*) FILTER (
            WHERE c.email IS NOT NULL AND BTRIM(c.email) <> ''
          )::int AS has_email,
          COUNT(*) FILTER (
            WHERE c.location IS NOT NULL AND BTRIM(c.location) <> ''
          )::int AS has_location,
          COUNT(*) FILTER (
            WHERE c.tech_stack IS NOT NULL AND BTRIM(c.tech_stack) <> ''
          )::int AS has_tech_stack,
          COUNT(*) FILTER (WHERE cmc.company_id IS NOT NULL)::int AS has_meaningful_category,
          COUNT(*) FILTER (WHERE c.last_checked_at IS NOT NULL)::int AS ever_crawled,
          COUNT(*) FILTER (WHERE c.approval_status = 'PENDING')::int AS pending_approval,
          COUNT(*) FILTER (WHERE c.needs_manual_review = true)::int AS needs_manual_review,
          COUNT(*) FILTER (WHERE c.needs_enrichment = true)::int AS needs_enrichment,
          COUNT(*) FILTER (WHERE c.crawl_failed = true)::int AS crawl_failed
        FROM companies c
        LEFT JOIN company_meaningful_cats cmc ON cmc.company_id = c.id
      `),

        this.prisma.$queryRaw<RawConcentrationRow[]>(Prisma.sql`
        SELECT
          c.id AS company_id,
          c.name AS company_name,
          COALESCE(NULLIF(BTRIM(c.recommended_action), ''), 'UNASSIGNED') AS recommended_action,
          c.crawl_failed,
          COUNT(j.id) FILTER (WHERE j.status = 'OPEN')::int AS open_jobs,
          COUNT(j.id) FILTER (WHERE j.status = 'CLOSED')::int AS closed_jobs,
          c.last_checked_at
        FROM companies c
        JOIN jobs j ON j.company_id = c.id
        GROUP BY c.id, c.name, c.recommended_action, c.crawl_failed, c.last_checked_at
        HAVING COUNT(j.id) FILTER (WHERE j.status = 'OPEN') > 0
        ORDER BY open_jobs DESC, closed_jobs DESC, c.name ASC
        LIMIT 10
      `),

        this.prisma.$queryRaw<RawJobQualityRow[]>(Prisma.sql`
        SELECT
          COUNT(*) FILTER (
            WHERE status = 'OPEN' AND skills IS NOT NULL AND BTRIM(skills) <> ''
          )::int AS open_with_skills,
          COUNT(*) FILTER (
            WHERE status = 'OPEN' AND experience IS NOT NULL AND BTRIM(experience) <> ''
          )::int AS open_with_experience,
          COUNT(*) FILTER (
            WHERE status = 'OPEN' AND location IS NOT NULL AND BTRIM(location) <> ''
          )::int AS open_with_location,
          COUNT(*) FILTER (
            WHERE status = 'OPEN' AND application_deadline IS NOT NULL
          )::int AS open_with_deadline,
          COUNT(*) FILTER (
            WHERE status = 'OPEN' AND application_url IS NOT NULL AND BTRIM(application_url) <> ''
          )::int AS open_with_application_url,
          COUNT(*) FILTER (
            WHERE status = 'OPEN' AND work_mode IS NOT NULL AND BTRIM(work_mode) <> ''
          )::int AS open_with_work_mode
        FROM jobs
      `),

        this.prisma.$queryRaw<RawWorkModeRow[]>(Prisma.sql`
        SELECT
          CASE
            WHEN work_mode IS NULL OR BTRIM(work_mode) = '' THEN 'Unspecified'
            WHEN LOWER(BTRIM(work_mode)) LIKE '%remote%' THEN 'Remote'
            WHEN LOWER(BTRIM(work_mode)) LIKE '%hybrid%' THEN 'Hybrid'
            WHEN LOWER(BTRIM(work_mode)) LIKE '%onsite%' OR LOWER(BTRIM(work_mode)) LIKE '%on-site%' THEN 'Onsite'
            ELSE BTRIM(work_mode)
          END AS work_mode,
          COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open_jobs,
          COUNT(*) FILTER (WHERE status = 'CLOSED')::int AS closed_jobs,
          COUNT(*)::int AS total_jobs
        FROM jobs
        GROUP BY 1
        ORDER BY open_jobs DESC, total_jobs DESC, work_mode ASC
      `),
      ]);

    const s = summaryRows[0];
    const h = hygieneRows[0];
    const jq = jobQualityRows[0];

    const openJobs = Number(s?.open_jobs ?? 0);
    const totalCompanies = Number(h?.total_companies ?? s?.total_companies ?? 0);
    const monitorReadyCompanies = Number(s?.monitor_ready_companies ?? 0);
    const monitorReadyWithOpenJobs = Number(s?.monitor_ready_with_open_jobs ?? 0);

    const summary: AnalyticsSummaryMetrics = {
      totalCompanies: Number(s?.total_companies ?? 0),
      approvedCompanies: Number(s?.approved_companies ?? 0),
      pendingCompanies: Number(s?.pending_companies ?? 0),
      rejectedCompanies: Number(s?.rejected_companies ?? 0),
      activeCompanies: Number(s?.active_companies ?? 0),
      monitorReadyCompanies,
      monitorReadyHealthy: Number(s?.monitor_ready_healthy ?? 0),
      monitorReadyQuarantined: Number(s?.monitor_ready_quarantined ?? 0),
      monitorReadyWithOpenJobs,
      neverCrawledMonitorReady: Number(s?.never_crawled_monitor_ready ?? 0),
      companiesOtherOnlyOrUncategorized: Number(s?.companies_other_only_or_uncategorized ?? 0),
      totalJobs: Number(s?.total_jobs ?? 0),
      openJobs,
      closedJobs: Number(s?.closed_jobs ?? 0),
      staleOpenJobs7d: Number(s?.stale_open_jobs_7d ?? 0),
      staleOpenJobs14d: Number(s?.stale_open_jobs_14d ?? 0),
      expiredDeadlineOpenJobs: Number(s?.expired_deadline_open_jobs ?? 0),
      missingDeadlineOpenJobs: Number(s?.missing_deadline_open_jobs ?? 0),
      missingApplicationUrlOpenJobs: Number(s?.missing_application_url_open_jobs ?? 0),
      openJobsWithDirectCategory: Number(s?.open_jobs_with_direct_category ?? 0),
      openJobsCompanyInheritedOnly: Number(s?.open_jobs_company_inherited_only ?? 0),
      openJobsUncategorized: Number(s?.open_jobs_uncategorized ?? 0),
      windowCrawlRuns: Number(s?.window_crawl_runs ?? 0),
      windowCrawlSuccess: Number(s?.window_crawl_success ?? 0),
      windowCrawlFailures: Number(s?.window_crawl_failures ?? 0),
      windowUniqueCompaniesCrawled: Number(s?.window_unique_companies_crawled ?? 0),
      windowZeroJobSuccessRuns: Number(s?.window_zero_job_success_runs ?? 0),
    };

    const actionPipeline: ActionPipelineRow[] = actionRows.map((row) => ({
      action: row.action,
      totalCompanies: Number(row.total_companies),
      activeCompanies: Number(row.active_companies),
      approvedCompanies: Number(row.approved_companies),
      pendingCompanies: Number(row.pending_companies),
      crawlFailedCompanies: Number(row.crawl_failed_companies),
      needsManualReview: Number(row.needs_manual_review),
      needsEnrichment: Number(row.needs_enrichment),
      neverCrawled: Number(row.never_crawled),
      companiesWithOpenJobs: Number(row.companies_with_open_jobs),
      openJobs: Number(row.open_jobs),
      closedJobs: Number(row.closed_jobs),
    }));

    const companyHygiene: HygieneAuditRow[] = [
      {
        key: 'has_website_url',
        label: 'Has Website URL',
        group: 'readiness',
        count: Number(h?.has_website_url ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.has_website_url ?? 0), totalCompanies),
        filterHref: '/admin/companies',
      },
      {
        key: 'has_career_url',
        label: 'Has Career Page URL',
        group: 'readiness',
        count: Number(h?.has_career_url ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.has_career_url ?? 0), totalCompanies),
        filterHref: '/admin/companies?action=MONITOR_READY',
      },
      {
        key: 'has_meaningful_category',
        label: 'Meaningful Category (excl. Other)',
        group: 'readiness',
        count: Number(h?.has_meaningful_category ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.has_meaningful_category ?? 0), totalCompanies),
        filterHref: '/admin/categories',
      },
      {
        key: 'ever_crawled',
        label: 'Ever Crawled (Checked ≥1x)',
        group: 'readiness',
        count: Number(h?.ever_crawled ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.ever_crawled ?? 0), totalCompanies),
        filterHref: '/admin/crawl-logs',
      },
      {
        key: 'has_linkedin_url',
        label: 'Has LinkedIn Profile URL',
        group: 'readiness',
        count: Number(h?.has_linkedin_url ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.has_linkedin_url ?? 0), totalCompanies),
        filterHref: '/admin/companies?action=ENRICH_FROM_LINKEDIN',
      },
      {
        key: 'has_location',
        label: 'Has Location Metadata',
        group: 'readiness',
        count: Number(h?.has_location ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.has_location ?? 0), totalCompanies),
        filterHref: '/admin/companies',
      },
      {
        key: 'has_tech_stack',
        label: 'Has Tech Stack Hint',
        group: 'readiness',
        count: Number(h?.has_tech_stack ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.has_tech_stack ?? 0), totalCompanies),
        filterHref: '/admin/companies',
      },
      {
        key: 'has_email',
        label: 'Has Contact Email',
        group: 'readiness',
        count: Number(h?.has_email ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.has_email ?? 0), totalCompanies),
        filterHref: '/admin/companies',
      },
      {
        key: 'crawl_failed',
        label: 'Crawl Quarantined (Failed)',
        group: 'risk',
        count: Number(h?.crawl_failed ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.crawl_failed ?? 0), totalCompanies),
        filterHref: '/admin/companies?crawlFailed=true',
      },
      {
        key: 'needs_manual_review',
        label: 'Flagged for Manual Review',
        group: 'risk',
        count: Number(h?.needs_manual_review ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.needs_manual_review ?? 0), totalCompanies),
        filterHref: '/admin/companies?needsManualReview=true',
      },
      {
        key: 'needs_enrichment',
        label: 'Pending Data Enrichment',
        group: 'risk',
        count: Number(h?.needs_enrichment ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.needs_enrichment ?? 0), totalCompanies),
        filterHref: '/admin/companies?action=ENRICH_FROM_LINKEDIN',
      },
      {
        key: 'pending_approval',
        label: 'Pending Admin Approval',
        group: 'risk',
        count: Number(h?.pending_approval ?? 0),
        total: totalCompanies,
        ratePct: pct(Number(h?.pending_approval ?? 0), totalCompanies),
        filterHref: '/admin/companies?approvalStatus=PENDING',
      },
    ];

    // Compute total distinct companies with >=1 OPEN job cleanly from actionPipeline
    const companiesWithOpenJobs = actionPipeline.reduce(
      (sum, row) => sum + row.companiesWithOpenJobs,
      0,
    );

    let cumulative = 0;
    const topCompanies: ConcentrationCompanyRow[] = concentrationRows.map((row) => {
      const companyOpen = Number(row.open_jobs);
      const share = pct(companyOpen, openJobs);
      cumulative = Math.min(100, Math.round((cumulative + share) * 10) / 10);
      return {
        companyId: row.company_id,
        companyName: row.company_name,
        recommendedAction: row.recommended_action,
        crawlFailed: Boolean(row.crawl_failed),
        openJobs: companyOpen,
        closedJobs: Number(row.closed_jobs),
        shareOfOpenJobsPct: share,
        cumulativeSharePct: cumulative,
        lastCheckedAt: row.last_checked_at ? row.last_checked_at.toISOString() : null,
      };
    });

    const top5Open = topCompanies.slice(0, 5).reduce((sum, item) => sum + item.openJobs, 0);
    const top10Open = topCompanies.reduce((sum, item) => sum + item.openJobs, 0);

    const hiringConcentration: HiringConcentrationMetrics = {
      companiesWithOpenJobs,
      zeroOpenJobMonitorReadyCount: Math.max(0, monitorReadyCompanies - monitorReadyWithOpenJobs),
      top5SharePct: pct(top5Open, openJobs),
      top10SharePct: pct(top10Open, openJobs),
      topCompanies,
    };

    const jobReadiness: JobCompletenessMetrics = {
      openJobsWithSkills: Number(jq?.open_with_skills ?? 0),
      openJobsWithExperience: Number(jq?.open_with_experience ?? 0),
      openJobsWithLocation: Number(jq?.open_with_location ?? 0),
      openJobsWithDeadline: Number(jq?.open_with_deadline ?? 0),
      openJobsWithApplicationUrl: Number(jq?.open_with_application_url ?? 0),
      openJobsWithWorkMode: Number(jq?.open_with_work_mode ?? 0),
      workModes: workModeRows.map((row) => ({
        workMode: row.work_mode,
        openJobs: Number(row.open_jobs),
        closedJobs: Number(row.closed_jobs),
        totalJobs: Number(row.total_jobs),
      })),
    };

    return {
      generatedAt: new Date().toISOString(),
      windowDays,
      summary,
      actionPipeline,
      companyHygiene,
      hiringConcentration,
      jobReadiness,
    };
  }
}
