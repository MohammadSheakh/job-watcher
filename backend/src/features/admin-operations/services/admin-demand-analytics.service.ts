import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@app/database';
import { AnalyticsOverviewQueryDto } from '../dto/analytics-overview-query.dto.js';

export interface CandidateSummaryMetrics {
  totalCandidates: number;
  approvedActiveCandidates: number;
  pendingCandidates: number;
  rejectedCandidates: number;
  inactiveCandidates: number;
  mustChangePasswordCount: number;
  googleLinkedCount: number;
  passwordConfiguredCount: number;
  candidatesWithSkills: number;
  candidatesWithPreferences: number;
  candidatesWithNotifications: number;
  avgMinimumMatchScore: number | null;
  windowNotifications: number;
  allTimeNotifications: number;
  uniqueCandidatesNotified: number;
  uniqueJobsNotified: number;
  avgMatchScore: number | null;
  p50MatchScore: number | null;
  p90MatchScore: number | null;
  unscoredNotifications: number;
  totalSearchRuns: number;
  successfulSearchRuns: number;
  failedSearchRuns: number;
  zeroMatchSearchRuns: number;
}

export interface MatchScoreBucketRow {
  bucket: string;
  count: number;
}

export interface SupplyDemandGapRow {
  categoryId: string;
  name: string;
  type: 'technology' | 'domain' | 'sector' | 'other';
  preferredByCandidates: number;
  excludedByCandidates: number;
  openJobsScopeAll: number;
  openJobsDirectOnly: number;
  companiesTagged: number;
}

export interface WorkModeAlignmentRow {
  workMode: string;
  candidatesPreferring: number;
  openJobsOffering: number;
}

export interface PipelineStateRow {
  status: string;
  totalEntries: number;
  uniqueCandidates: number;
  uniqueCompanies: number;
  totalReapplies: number;
}

export interface CompanySentimentRow {
  companyId: string;
  companyName: string;
  planningCount: number;
  appliedCount: number;
  excludedCount: number;
}

export interface QuickSearchModeRow {
  mode: string;
  totalRuns: number;
  successfulRuns: number;
  zeroMatchRuns: number;
  companiesChecked: number;
  jobsFound: number;
  matchesFound: number;
}

export interface AdminDemandAnalytics {
  generatedAt: string;
  windowDays: number;
  summary: CandidateSummaryMetrics;
  matchScoreHistogram: MatchScoreBucketRow[];
  supplyDemandGaps: SupplyDemandGapRow[];
  workModeAlignment: WorkModeAlignmentRow[];
  pipelineStates: PipelineStateRow[];
  companySentiment: CompanySentimentRow[];
  quickSearchModes: QuickSearchModeRow[];
}

interface RawDemandSummaryRow {
  total_candidates: number;
  approved_active_candidates: number;
  pending_candidates: number;
  rejected_candidates: number;
  inactive_candidates: number;
  must_change_password_count: number;
  google_linked_count: number;
  password_configured_count: number;
  candidates_with_skills: number;
  candidates_with_preferences: number;
  candidates_with_notifications: number;
  avg_minimum_match_score: number | null;
  window_notifications: number;
  all_time_notifications: number;
  unique_candidates_notified: number;
  unique_jobs_notified: number;
  avg_match_score: number | null;
  p50_match_score: number | null;
  p90_match_score: number | null;
  unscored_notifications: number;
  total_search_runs: number;
  successful_search_runs: number;
  failed_search_runs: number;
  zero_match_search_runs: number;
}

interface RawBucketRow {
  bucket: string;
  count: number;
}

interface RawSupplyDemandRow {
  category_id: string;
  name: string;
  type: 'technology' | 'domain' | 'sector' | 'other';
  preferred_by_candidates: number;
  excluded_by_candidates: number;
  open_jobs_scope_all: number;
  open_jobs_direct_only: number;
  companies_tagged: number;
}

interface RawWorkModeAlignRow {
  work_mode: string;
  candidates_preferring: number;
  open_jobs_offering: number;
}

interface RawPipelineRow {
  status: string;
  total_entries: number;
  unique_candidates: number;
  unique_companies: number;
  total_reapplies: number;
}

interface RawSentimentRow {
  company_id: string;
  company_name: string;
  planning_count: number;
  applied_count: number;
  excluded_count: number;
}

interface RawQuickSearchRow {
  mode: string;
  total_runs: number;
  successful_runs: number;
  zero_match_runs: number;
  companies_checked: number;
  jobs_found: number;
  matches_found: number;
}

function toNullableInt(val: number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num) : null;
}

/**
 * Computes candidate demand vs. open-job supply gaps, notification match-score
 * quality, quick-search conversion, and candidate company pipeline sentiment.
 */
@Injectable()
export class AdminDemandAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDemandAnalytics(query: AnalyticsOverviewQueryDto): Promise<AdminDemandAnalytics> {
    const windowDays = query.windowDays ?? 30;
    const windowStart =
      windowDays > 0 ? new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000) : null;

    const notifWindowFilter = windowStart
      ? Prisma.sql`n.sent_at >= ${windowStart}`
      : Prisma.sql`TRUE`;
    const searchWindowFilter = windowStart
      ? Prisma.sql`sr.requested_at >= ${windowStart}`
      : Prisma.sql`TRUE`;

    const [
      summaryRows,
      histogramRows,
      gapRows,
      workModeRows,
      pipelineRows,
      sentimentRows,
      quickSearchRows,
    ] = await Promise.all([
      this.prisma.$queryRaw<RawDemandSummaryRow[]>(Prisma.sql`
        WITH notified_candidates AS (
          SELECT DISTINCT n.candidate_id
          FROM notifications n
        ),
        cand_stats AS (
          SELECT
            COUNT(*)::int AS total_candidates,
            COUNT(*) FILTER (WHERE c.approval_status = 'APPROVED' AND c.active = true)::int AS approved_active_candidates,
            COUNT(*) FILTER (WHERE c.approval_status = 'PENDING')::int AS pending_candidates,
            COUNT(*) FILTER (WHERE c.approval_status = 'REJECTED')::int AS rejected_candidates,
            COUNT(*) FILTER (WHERE c.active = false)::int AS inactive_candidates,
            COUNT(*) FILTER (
              WHERE c.approval_status = 'APPROVED'
                AND c.active = true
                AND ca.must_change_password = true
            )::int AS must_change_password_count,
            COUNT(*) FILTER (WHERE ca.google_sub IS NOT NULL)::int AS google_linked_count,
            COUNT(*) FILTER (WHERE ca.password_hash IS NOT NULL)::int AS password_configured_count,
            COUNT(*) FILTER (
              WHERE c.skills IS NOT NULL AND BTRIM(c.skills) <> ''
            )::int AS candidates_with_skills,
            COUNT(*) FILTER (
              WHERE c.preferred_categories IS NOT NULL AND BTRIM(c.preferred_categories) <> ''
            )::int AS candidates_with_preferences,
            COUNT(*) FILTER (
              WHERE c.approval_status = 'APPROVED'
                AND c.active = true
                AND nc.candidate_id IS NOT NULL
            )::int AS candidates_with_notifications,
            ROUND(AVG(c.minimum_match_score))::int AS avg_minimum_match_score
          FROM candidates c
          LEFT JOIN candidate_auth ca ON ca.candidate_id = c.id
          LEFT JOIN notified_candidates nc ON nc.candidate_id = c.id
        ),
        notif_stats AS (
          SELECT
            COUNT(*) FILTER (WHERE ${notifWindowFilter})::int AS window_notifications,
            COUNT(*)::int AS all_time_notifications,
            COUNT(DISTINCT n.candidate_id) FILTER (WHERE ${notifWindowFilter})::int AS unique_candidates_notified,
            COUNT(DISTINCT n.job_id) FILTER (WHERE ${notifWindowFilter})::int AS unique_jobs_notified,
            ROUND(AVG(n.match_score) FILTER (WHERE ${notifWindowFilter} AND n.match_score IS NOT NULL))::int AS avg_match_score,
            ROUND(
              PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY n.match_score)
              FILTER (WHERE ${notifWindowFilter} AND n.match_score IS NOT NULL)
            )::int AS p50_match_score,
            ROUND(
              PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY n.match_score)
              FILTER (WHERE ${notifWindowFilter} AND n.match_score IS NOT NULL)
            )::int AS p90_match_score,
            COUNT(*) FILTER (WHERE ${notifWindowFilter} AND n.match_score IS NULL)::int AS unscored_notifications
          FROM notifications n
        ),
        search_stats AS (
          SELECT
            COUNT(*)::int AS total_search_runs,
            COUNT(*) FILTER (WHERE sr.success = true)::int AS successful_search_runs,
            COUNT(*) FILTER (WHERE sr.success = false)::int AS failed_search_runs,
            COUNT(*) FILTER (WHERE sr.success = true AND sr.matches_found = 0)::int AS zero_match_search_runs
          FROM candidate_search_runs sr
          WHERE ${searchWindowFilter}
        )
        SELECT cs.*, ns.*, ss.*
        FROM cand_stats cs
        CROSS JOIN notif_stats ns
        CROSS JOIN search_stats ss
      `),

      this.prisma.$queryRaw<RawBucketRow[]>(Prisma.sql`
        SELECT
          bucket,
          COUNT(*)::int AS count
        FROM (
          SELECT
            CASE
              WHEN n.match_score IS NULL THEN 'Unscored'
              WHEN n.match_score >= 90 THEN '90-100'
              WHEN n.match_score >= 80 THEN '80-89'
              WHEN n.match_score >= 70 THEN '70-79'
              WHEN n.match_score >= 60 THEN '60-69'
              ELSE '<60'
            END AS bucket
          FROM notifications n
          WHERE ${notifWindowFilter}
        ) b
        GROUP BY bucket
        ORDER BY CASE bucket
          WHEN '90-100' THEN 1
          WHEN '80-89' THEN 2
          WHEN '70-79' THEN 3
          WHEN '60-69' THEN 4
          WHEN '<60' THEN 5
          ELSE 6
        END
      `),

      this.prisma.$queryRaw<RawSupplyDemandRow[]>(Prisma.sql`
        WITH active_candidates AS (
          SELECT id, preferred_categories, excluded_categories
          FROM candidates
          WHERE approval_status = 'APPROVED' AND active = true
        ),
        pref_tokens AS (
          SELECT DISTINCT
            ac.id AS candidate_id,
            LOWER(BTRIM(tok)) AS cat_name
          FROM active_candidates ac,
          LATERAL UNNEST(STRING_TO_ARRAY(COALESCE(ac.preferred_categories, ''), ',')) AS tok
          WHERE BTRIM(tok) <> ''
        ),
        excl_tokens AS (
          SELECT DISTINCT
            ac.id AS candidate_id,
            LOWER(BTRIM(tok)) AS cat_name
          FROM active_candidates ac,
          LATERAL UNNEST(STRING_TO_ARRAY(COALESCE(ac.excluded_categories, ''), ',')) AS tok
          WHERE BTRIM(tok) <> ''
        ),
        open_jobs AS (
          SELECT id, company_id
          FROM jobs
          WHERE status = 'OPEN'
        ),
        direct_job_cats AS (
          SELECT jc.category_id, COUNT(DISTINCT jc.job_id)::int AS cnt
          FROM job_categories jc
          JOIN open_jobs oj ON oj.id = jc.job_id
          GROUP BY jc.category_id
        ),
        all_scope_cats AS (
          SELECT category_id, COUNT(DISTINCT job_id)::int AS cnt
          FROM (
            SELECT jc.category_id, jc.job_id
            FROM job_categories jc
            JOIN open_jobs oj ON oj.id = jc.job_id
            UNION
            SELECT cc.category_id, oj.id AS job_id
            FROM open_jobs oj
            JOIN company_categories cc ON cc.company_id = oj.company_id
          ) u
          GROUP BY category_id
        ),
        comp_counts AS (
          SELECT category_id, COUNT(DISTINCT company_id)::int AS cnt
          FROM company_categories
          GROUP BY category_id
        )
        SELECT
          cat.id::text AS category_id,
          cat.name,
          LOWER(cat.type) AS type,
          COUNT(DISTINCT pt.candidate_id)::int AS preferred_by_candidates,
          COUNT(DISTINCT et.candidate_id)::int AS excluded_by_candidates,
          COALESCE(ascats.cnt, 0)::int AS open_jobs_scope_all,
          COALESCE(djc.cnt, 0)::int AS open_jobs_direct_only,
          COALESCE(cc.cnt, 0)::int AS companies_tagged
        FROM categories cat
        LEFT JOIN pref_tokens pt ON pt.cat_name = LOWER(cat.name)
        LEFT JOIN excl_tokens et ON et.cat_name = LOWER(cat.name)
        LEFT JOIN all_scope_cats ascats ON ascats.category_id = cat.id
        LEFT JOIN direct_job_cats djc ON djc.category_id = cat.id
        LEFT JOIN comp_counts cc ON cc.category_id = cat.id
        WHERE LOWER(cat.type) <> 'other' AND LOWER(cat.name) <> 'other'
        GROUP BY cat.id, cat.name, cat.type, ascats.cnt, djc.cnt, cc.cnt
        ORDER BY preferred_by_candidates DESC, open_jobs_scope_all DESC, cat.name ASC
      `),

      this.prisma.$queryRaw<RawWorkModeAlignRow[]>(Prisma.sql`
        WITH modes AS (
          SELECT 'Remote'::text AS mode
          UNION ALL SELECT 'Hybrid'::text
          UNION ALL SELECT 'Onsite'::text
        ),
        cand_modes AS (
          SELECT
            CASE
              WHEN LOWER(BTRIM(tok)) LIKE '%remote%' THEN 'Remote'
              WHEN LOWER(BTRIM(tok)) LIKE '%hybrid%' THEN 'Hybrid'
              WHEN LOWER(BTRIM(tok)) LIKE '%onsite%' OR LOWER(BTRIM(tok)) LIKE '%on-site%' THEN 'Onsite'
              ELSE NULL
            END AS mode,
            c.id AS candidate_id
          FROM candidates c,
          LATERAL UNNEST(STRING_TO_ARRAY(COALESCE(c.preferred_work_modes, ''), ',')) AS tok
          WHERE c.approval_status = 'APPROVED' AND c.active = true AND BTRIM(tok) <> ''
        ),
        job_modes AS (
          SELECT
            CASE
              WHEN LOWER(BTRIM(j.work_mode)) LIKE '%remote%' THEN 'Remote'
              WHEN LOWER(BTRIM(j.work_mode)) LIKE '%hybrid%' THEN 'Hybrid'
              WHEN LOWER(BTRIM(j.work_mode)) LIKE '%onsite%' OR LOWER(BTRIM(j.work_mode)) LIKE '%on-site%' THEN 'Onsite'
              ELSE NULL
            END AS mode,
            j.id AS job_id
          FROM jobs j
          WHERE j.status = 'OPEN' AND j.work_mode IS NOT NULL AND BTRIM(j.work_mode) <> ''
        )
        SELECT
          m.mode AS work_mode,
          COUNT(DISTINCT cm.candidate_id)::int AS candidates_preferring,
          COUNT(DISTINCT jm.job_id)::int AS open_jobs_offering
        FROM modes m
        LEFT JOIN cand_modes cm ON cm.mode = m.mode
        LEFT JOIN job_modes jm ON jm.mode = m.mode
        GROUP BY m.mode
        ORDER BY CASE m.mode WHEN 'Remote' THEN 1 WHEN 'Hybrid' THEN 2 ELSE 3 END
      `),

      this.prisma.$queryRaw<RawPipelineRow[]>(Prisma.sql`
        SELECT
          status,
          COUNT(*)::int AS total_entries,
          COUNT(DISTINCT candidate_id)::int AS unique_candidates,
          COUNT(DISTINCT company_id)::int AS unique_companies,
          COALESCE(SUM(reapply_count), 0)::int AS total_reapplies
        FROM candidate_company_state
        GROUP BY status
        ORDER BY total_entries DESC, status ASC
      `),

      this.prisma.$queryRaw<RawSentimentRow[]>(Prisma.sql`
        SELECT
          c.id AS company_id,
          c.name AS company_name,
          COUNT(*) FILTER (WHERE ccs.status = 'PLANNING')::int AS planning_count,
          COUNT(*) FILTER (WHERE ccs.status = 'APPLIED')::int AS applied_count,
          COUNT(*) FILTER (WHERE ccs.status = 'EXCLUDED')::int AS excluded_count
        FROM candidate_company_state ccs
        JOIN companies c ON c.id = ccs.company_id
        GROUP BY c.id, c.name
        ORDER BY (COUNT(*) FILTER (WHERE ccs.status = 'EXCLUDED') + COUNT(*) FILTER (WHERE ccs.status = 'APPLIED')) DESC,
                 COUNT(*) DESC,
                 c.name ASC
        LIMIT 12
      `),

      this.prisma.$queryRaw<RawQuickSearchRow[]>(Prisma.sql`
        SELECT
          sr.mode,
          COUNT(*)::int AS total_runs,
          COUNT(*) FILTER (WHERE sr.success = true)::int AS successful_runs,
          COUNT(*) FILTER (WHERE sr.success = true AND sr.matches_found = 0)::int AS zero_match_runs,
          COALESCE(SUM(sr.companies_checked), 0)::int AS companies_checked,
          COALESCE(SUM(sr.jobs_found), 0)::int AS jobs_found,
          COALESCE(SUM(sr.matches_found), 0)::int AS matches_found
        FROM candidate_search_runs sr
        WHERE ${searchWindowFilter}
        GROUP BY sr.mode
        ORDER BY total_runs DESC, sr.mode ASC
      `),
    ]);

    const s = summaryRows[0];

    const summary: CandidateSummaryMetrics = {
      totalCandidates: Number(s?.total_candidates ?? 0),
      approvedActiveCandidates: Number(s?.approved_active_candidates ?? 0),
      pendingCandidates: Number(s?.pending_candidates ?? 0),
      rejectedCandidates: Number(s?.rejected_candidates ?? 0),
      inactiveCandidates: Number(s?.inactive_candidates ?? 0),
      mustChangePasswordCount: Number(s?.must_change_password_count ?? 0),
      googleLinkedCount: Number(s?.google_linked_count ?? 0),
      passwordConfiguredCount: Number(s?.password_configured_count ?? 0),
      candidatesWithSkills: Number(s?.candidates_with_skills ?? 0),
      candidatesWithPreferences: Number(s?.candidates_with_preferences ?? 0),
      candidatesWithNotifications: Number(s?.candidates_with_notifications ?? 0),
      avgMinimumMatchScore: toNullableInt(s?.avg_minimum_match_score),
      windowNotifications: Number(s?.window_notifications ?? 0),
      allTimeNotifications: Number(s?.all_time_notifications ?? 0),
      uniqueCandidatesNotified: Number(s?.unique_candidates_notified ?? 0),
      uniqueJobsNotified: Number(s?.unique_jobs_notified ?? 0),
      avgMatchScore: toNullableInt(s?.avg_match_score),
      p50MatchScore: toNullableInt(s?.p50_match_score),
      p90MatchScore: toNullableInt(s?.p90_match_score),
      unscoredNotifications: Number(s?.unscored_notifications ?? 0),
      totalSearchRuns: Number(s?.total_search_runs ?? 0),
      successfulSearchRuns: Number(s?.successful_search_runs ?? 0),
      failedSearchRuns: Number(s?.failed_search_runs ?? 0),
      zeroMatchSearchRuns: Number(s?.zero_match_search_runs ?? 0),
    };

    return {
      generatedAt: new Date().toISOString(),
      windowDays,
      summary,
      matchScoreHistogram: histogramRows.map((r) => ({
        bucket: r.bucket,
        count: Number(r.count),
      })),
      supplyDemandGaps: gapRows.map((r) => ({
        categoryId: r.category_id,
        name: r.name,
        type: r.type,
        preferredByCandidates: Number(r.preferred_by_candidates),
        excludedByCandidates: Number(r.excluded_by_candidates),
        openJobsScopeAll: Number(r.open_jobs_scope_all),
        openJobsDirectOnly: Number(r.open_jobs_direct_only),
        companiesTagged: Number(r.companies_tagged),
      })),
      workModeAlignment: workModeRows.map((r) => ({
        workMode: r.work_mode,
        candidatesPreferring: Number(r.candidates_preferring),
        openJobsOffering: Number(r.open_jobs_offering),
      })),
      pipelineStates: pipelineRows.map((r) => ({
        status: r.status,
        totalEntries: Number(r.total_entries),
        uniqueCandidates: Number(r.unique_candidates),
        uniqueCompanies: Number(r.unique_companies),
        totalReapplies: Number(r.total_reapplies),
      })),
      companySentiment: sentimentRows.map((r) => ({
        companyId: r.company_id,
        companyName: r.company_name,
        planningCount: Number(r.planning_count),
        appliedCount: Number(r.applied_count),
        excludedCount: Number(r.excluded_count),
      })),
      quickSearchModes: quickSearchRows.map((r) => ({
        mode: r.mode,
        totalRuns: Number(r.total_runs),
        successfulRuns: Number(r.successful_runs),
        zeroMatchRuns: Number(r.zero_match_runs),
        companiesChecked: Number(r.companies_checked),
        jobsFound: Number(r.jobs_found),
        matchesFound: Number(r.matches_found),
      })),
    };
  }
}

