import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@app/database';
import { AnalyticsTaxonomyQueryDto } from '../dto/analytics-taxonomy-query.dto.js';

export type CategoryDimension = 'technology' | 'domain' | 'sector' | 'other';

export interface MatchScopeBreakdown {
  totalJobs: number;
  scopeAllJobs: number;
  scopeJobOnlyJobs: number;
  scopeCompanyOnlyJobs: number;
  directOnlyJobs: number;
  bothVerifiedJobs: number;
  companyInheritedOnlyJobs: number;
  uncategorizedJobs: number;
}

export interface DimensionScopeRow {
  dimension: 'technology' | 'domain' | 'sector';
  totalJobs: number;
  scopeAllJobs: number;
  scopeJobOnlyJobs: number;
  scopeCompanyOnlyJobs: number;
  directOnlyJobs: number;
  bothVerifiedJobs: number;
  companyInheritedOnlyJobs: number;
  uncoveredJobs: number;
}

export interface CategoryAttributionRow {
  categoryId: string;
  name: string;
  type: CategoryDimension;
  totalCompanies: number;
  monitorReadyCompanies: number;
  companiesWithJobs: number;
  scopeAllJobs: number;
  scopeJobOnlyJobs: number;
  scopeCompanyOnlyJobs: number;
  directOnlyJobs: number;
  bothVerifiedJobs: number;
  companyInheritedOnlyJobs: number;
  titleTaggedJobs: number;
  skillsTaggedJobs: number;
  descriptionTaggedJobs: number;
}

export interface ClassificationSourceRow {
  source: string;
  count: number;
}

export interface TechDomainPair {
  technology: string;
  domain: string;
  directCount: number;
  allScopeCount: number;
}

export interface TechDomainMatrix {
  technologies: string[];
  domains: string[];
  pairs: TechDomainPair[];
}

export interface AdminTaxonomyAnalytics {
  generatedAt: string;
  jobStatus: 'OPEN' | 'CLOSED' | 'ALL';
  scopeSummary: MatchScopeBreakdown;
  dimensionScopes: DimensionScopeRow[];
  categories: CategoryAttributionRow[];
  jobSignalSources: ClassificationSourceRow[];
  companySignalSources: ClassificationSourceRow[];
  techDomainMatrix: TechDomainMatrix;
}

interface RawScopeSummaryRow {
  total_jobs: number;
  direct_only_jobs: number;
  both_verified_jobs: number;
  company_inherited_only_jobs: number;
  uncategorized_jobs: number;
}

interface RawDimensionScopeRow {
  dimension: 'technology' | 'domain' | 'sector';
  total_jobs: number;
  direct_only_jobs: number;
  both_verified_jobs: number;
  company_inherited_only_jobs: number;
  uncovered_jobs: number;
}

interface RawCategoryAttributionRow {
  category_id: string;
  name: string;
  type: CategoryDimension;
  total_companies: number;
  monitor_ready_companies: number;
  companies_with_jobs: number;
  scope_all_jobs: number;
  scope_job_only_jobs: number;
  scope_company_only_jobs: number;
  direct_only_jobs: number;
  both_verified_jobs: number;
  company_inherited_only_jobs: number;
  title_tagged_jobs: number;
  skills_tagged_jobs: number;
  description_tagged_jobs: number;
}

interface RawSourceRow {
  source: string;
  count: number;
}

interface RawMatrixRow {
  technology: string;
  domain: string;
  direct_count: number;
  all_scope_count: number;
}

/**
 * Computes job & company category attribution across technology, domain, sector,
 * and Match Scope (all vs job-only vs company-only vs verified overlap).
 */
@Injectable()
export class AdminTaxonomyAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getTaxonomy(query: AnalyticsTaxonomyQueryDto): Promise<AdminTaxonomyAnalytics> {
    const jobStatus = query.jobStatus ?? 'OPEN';
    const statusFilter =
      jobStatus === 'ALL' ? Prisma.sql`TRUE` : Prisma.sql`j.status = ${jobStatus}`;

    const [
      scopeSummaryRows,
      dimensionRows,
      categoryRows,
      jobSourceRows,
      companySourceRows,
      matrixRows,
    ] = await Promise.all([
      this.prisma.$queryRaw<RawScopeSummaryRow[]>(Prisma.sql`
        WITH target_jobs AS (
          SELECT j.id, j.company_id
          FROM jobs j
          WHERE ${statusFilter}
        ),
        job_meaningful AS (
          SELECT DISTINCT jc.job_id
          FROM job_categories jc
          JOIN categories cat ON cat.id = jc.category_id
          JOIN target_jobs tj ON tj.id = jc.job_id
          WHERE LOWER(cat.name) <> 'other'
        ),
        company_meaningful AS (
          SELECT DISTINCT cc.company_id
          FROM company_categories cc
          JOIN categories cat ON cat.id = cc.category_id
          WHERE LOWER(cat.name) <> 'other'
        )
        SELECT
          COUNT(*)::int AS total_jobs,
          COUNT(*) FILTER (WHERE jm.job_id IS NOT NULL AND cm.company_id IS NULL)::int AS direct_only_jobs,
          COUNT(*) FILTER (WHERE jm.job_id IS NOT NULL AND cm.company_id IS NOT NULL)::int AS both_verified_jobs,
          COUNT(*) FILTER (WHERE jm.job_id IS NULL AND cm.company_id IS NOT NULL)::int AS company_inherited_only_jobs,
          COUNT(*) FILTER (WHERE jm.job_id IS NULL AND cm.company_id IS NULL)::int AS uncategorized_jobs
        FROM target_jobs tj
        LEFT JOIN job_meaningful jm ON jm.job_id = tj.id
        LEFT JOIN company_meaningful cm ON cm.company_id = tj.company_id
      `),

      this.prisma.$queryRaw<RawDimensionScopeRow[]>(Prisma.sql`
        WITH dims AS (
          SELECT 'technology'::text AS dimension
          UNION ALL SELECT 'domain'::text
          UNION ALL SELECT 'sector'::text
        ),
        target_jobs AS (
          SELECT j.id, j.company_id
          FROM jobs j
          WHERE ${statusFilter}
        ),
        job_dim AS (
          SELECT DISTINCT jc.job_id, LOWER(cat.type) AS dimension
          FROM job_categories jc
          JOIN categories cat ON cat.id = jc.category_id
          JOIN target_jobs tj ON tj.id = jc.job_id
          WHERE LOWER(cat.name) <> 'other'
            AND LOWER(cat.type) IN ('technology', 'domain', 'sector')
        ),
        comp_dim AS (
          SELECT DISTINCT cc.company_id, LOWER(cat.type) AS dimension
          FROM company_categories cc
          JOIN categories cat ON cat.id = cc.category_id
          WHERE LOWER(cat.name) <> 'other'
            AND LOWER(cat.type) IN ('technology', 'domain', 'sector')
        )
        SELECT
          d.dimension,
          COUNT(tj.id)::int AS total_jobs,
          COUNT(tj.id) FILTER (WHERE jd.job_id IS NOT NULL AND cd.company_id IS NULL)::int AS direct_only_jobs,
          COUNT(tj.id) FILTER (WHERE jd.job_id IS NOT NULL AND cd.company_id IS NOT NULL)::int AS both_verified_jobs,
          COUNT(tj.id) FILTER (WHERE jd.job_id IS NULL AND cd.company_id IS NOT NULL)::int AS company_inherited_only_jobs,
          COUNT(tj.id) FILTER (WHERE jd.job_id IS NULL AND cd.company_id IS NULL)::int AS uncovered_jobs
        FROM dims d
        LEFT JOIN target_jobs tj ON TRUE
        LEFT JOIN job_dim jd ON jd.job_id = tj.id AND jd.dimension = d.dimension
        LEFT JOIN comp_dim cd ON cd.company_id = tj.company_id AND cd.dimension = d.dimension
        GROUP BY d.dimension
        ORDER BY CASE d.dimension
          WHEN 'technology' THEN 1
          WHEN 'domain' THEN 2
          ELSE 3
        END
      `),

      this.prisma.$queryRaw<RawCategoryAttributionRow[]>(Prisma.sql`
        WITH target_jobs AS (
          SELECT j.id, j.company_id
          FROM jobs j
          WHERE ${statusFilter}
        ),
        company_counts AS (
          SELECT
            cc.category_id,
            COUNT(DISTINCT cc.company_id)::int AS total_companies,
            COUNT(DISTINCT cc.company_id) FILTER (
              WHERE c.active = true
                AND c.approval_status = 'APPROVED'
                AND c.recommended_action = 'MONITOR_READY'
                AND c.career_url IS NOT NULL
                AND BTRIM(c.career_url) <> ''
            )::int AS monitor_ready_companies
          FROM company_categories cc
          JOIN companies c ON c.id = cc.company_id
          GROUP BY cc.category_id
        ),
        job_cat AS (
          SELECT jc.category_id, jc.job_id, LOWER(COALESCE(jc.source, '')) AS source
          FROM job_categories jc
          JOIN target_jobs tj ON tj.id = jc.job_id
        ),
        comp_job_cat AS (
          SELECT cc.category_id, tj.id AS job_id, tj.company_id
          FROM target_jobs tj
          JOIN company_categories cc ON cc.company_id = tj.company_id
        ),
        combined AS (
          SELECT
            COALESCE(jc.category_id, cjc.category_id) AS category_id,
            COALESCE(jc.job_id, cjc.job_id) AS job_id,
            tj.company_id,
            (jc.job_id IS NOT NULL) AS has_job,
            (cjc.job_id IS NOT NULL) AS has_company,
            jc.source AS job_source
          FROM job_cat jc
          FULL OUTER JOIN comp_job_cat cjc
            ON jc.job_id = cjc.job_id AND jc.category_id = cjc.category_id
          JOIN target_jobs tj ON tj.id = COALESCE(jc.job_id, cjc.job_id)
        ),
        agg AS (
          SELECT
            category_id,
            COUNT(*)::int AS scope_all_jobs,
            COUNT(*) FILTER (WHERE has_job)::int AS scope_job_only_jobs,
            COUNT(*) FILTER (WHERE has_company)::int AS scope_company_only_jobs,
            COUNT(*) FILTER (WHERE has_job AND NOT has_company)::int AS direct_only_jobs,
            COUNT(*) FILTER (WHERE has_job AND has_company)::int AS both_verified_jobs,
            COUNT(*) FILTER (WHERE NOT has_job AND has_company)::int AS company_inherited_only_jobs,
            COUNT(*) FILTER (WHERE has_job AND job_source = 'title')::int AS title_tagged_jobs,
            COUNT(*) FILTER (WHERE has_job AND job_source = 'skills')::int AS skills_tagged_jobs,
            COUNT(*) FILTER (WHERE has_job AND job_source = 'description')::int AS description_tagged_jobs,
            COUNT(DISTINCT company_id)::int AS companies_with_jobs
          FROM combined
          GROUP BY category_id
        )
        SELECT
          cat.id::text AS category_id,
          cat.name,
          LOWER(cat.type) AS type,
          COALESCE(cc.total_companies, 0)::int AS total_companies,
          COALESCE(cc.monitor_ready_companies, 0)::int AS monitor_ready_companies,
          COALESCE(a.companies_with_jobs, 0)::int AS companies_with_jobs,
          COALESCE(a.scope_all_jobs, 0)::int AS scope_all_jobs,
          COALESCE(a.scope_job_only_jobs, 0)::int AS scope_job_only_jobs,
          COALESCE(a.scope_company_only_jobs, 0)::int AS scope_company_only_jobs,
          COALESCE(a.direct_only_jobs, 0)::int AS direct_only_jobs,
          COALESCE(a.both_verified_jobs, 0)::int AS both_verified_jobs,
          COALESCE(a.company_inherited_only_jobs, 0)::int AS company_inherited_only_jobs,
          COALESCE(a.title_tagged_jobs, 0)::int AS title_tagged_jobs,
          COALESCE(a.skills_tagged_jobs, 0)::int AS skills_tagged_jobs,
          COALESCE(a.description_tagged_jobs, 0)::int AS description_tagged_jobs
        FROM categories cat
        LEFT JOIN company_counts cc ON cc.category_id = cat.id
        LEFT JOIN agg a ON a.category_id = cat.id
        ORDER BY LOWER(cat.type) ASC, COALESCE(a.scope_all_jobs, 0) DESC, COALESCE(cc.total_companies, 0) DESC, cat.name ASC
      `),

      this.prisma.$queryRaw<RawSourceRow[]>(Prisma.sql`
        SELECT
          COALESCE(NULLIF(BTRIM(jc.source), ''), 'unknown') AS source,
          COUNT(*)::int AS count
        FROM job_categories jc
        JOIN jobs j ON j.id = jc.job_id
        WHERE ${statusFilter}
        GROUP BY 1
        ORDER BY count DESC, source ASC
      `),

      this.prisma.$queryRaw<RawSourceRow[]>(Prisma.sql`
        SELECT
          COALESCE(NULLIF(BTRIM(cc.source), ''), 'unknown') AS source,
          COUNT(*)::int AS count
        FROM company_categories cc
        GROUP BY 1
        ORDER BY count DESC, source ASC
      `),

      this.prisma.$queryRaw<RawMatrixRow[]>(Prisma.sql`
        WITH target_jobs AS (
          SELECT j.id, j.company_id
          FROM jobs j
          WHERE ${statusFilter}
        ),
        direct_tech AS (
          SELECT jc.job_id, cat.id AS category_id, cat.name
          FROM job_categories jc
          JOIN categories cat ON cat.id = jc.category_id
          JOIN target_jobs tj ON tj.id = jc.job_id
          WHERE LOWER(cat.type) = 'technology' AND LOWER(cat.name) <> 'other'
        ),
        direct_domain AS (
          SELECT jc.job_id, cat.id AS category_id, cat.name
          FROM job_categories jc
          JOIN categories cat ON cat.id = jc.category_id
          JOIN target_jobs tj ON tj.id = jc.job_id
          WHERE LOWER(cat.type) = 'domain' AND LOWER(cat.name) <> 'other'
        ),
        all_tech AS (
          SELECT jc.job_id, cat.id AS category_id, cat.name
          FROM job_categories jc
          JOIN target_jobs tj ON tj.id = jc.job_id
          JOIN categories cat ON cat.id = jc.category_id
          WHERE LOWER(cat.type) = 'technology' AND LOWER(cat.name) <> 'other'
          UNION
          SELECT tj.id AS job_id, cat.id AS category_id, cat.name
          FROM target_jobs tj
          JOIN company_categories cc ON cc.company_id = tj.company_id
          JOIN categories cat ON cat.id = cc.category_id
          WHERE LOWER(cat.type) = 'technology' AND LOWER(cat.name) <> 'other'
        ),
        all_domain AS (
          SELECT jc.job_id, cat.id AS category_id, cat.name
          FROM job_categories jc
          JOIN target_jobs tj ON tj.id = jc.job_id
          JOIN categories cat ON cat.id = jc.category_id
          WHERE LOWER(cat.type) = 'domain' AND LOWER(cat.name) <> 'other'
          UNION
          SELECT tj.id AS job_id, cat.id AS category_id, cat.name
          FROM target_jobs tj
          JOIN company_categories cc ON cc.company_id = tj.company_id
          JOIN categories cat ON cat.id = cc.category_id
          WHERE LOWER(cat.type) = 'domain' AND LOWER(cat.name) <> 'other'
        ),
        top_tech AS (
          SELECT name
          FROM all_tech
          GROUP BY name
          ORDER BY COUNT(DISTINCT job_id) DESC, name ASC
          LIMIT 10
        ),
        top_domain AS (
          SELECT name
          FROM all_domain
          GROUP BY name
          ORDER BY COUNT(DISTINCT job_id) DESC, name ASC
          LIMIT 8
        ),
        direct_pairs AS (
          SELECT dt.name AS technology, dd.name AS domain, COUNT(DISTINCT dt.job_id)::int AS cnt
          FROM direct_tech dt
          JOIN direct_domain dd ON dd.job_id = dt.job_id
          JOIN top_tech tt ON tt.name = dt.name
          JOIN top_domain td ON td.name = dd.name
          GROUP BY dt.name, dd.name
        ),
        all_pairs AS (
          SELECT at.name AS technology, ad.name AS domain, COUNT(DISTINCT at.job_id)::int AS cnt
          FROM all_tech at
          JOIN all_domain ad ON ad.job_id = at.job_id
          JOIN top_tech tt ON tt.name = at.name
          JOIN top_domain td ON td.name = ad.name
          GROUP BY at.name, ad.name
        )
        SELECT
          tt.name AS technology,
          td.name AS domain,
          COALESCE(dp.cnt, 0)::int AS direct_count,
          COALESCE(ap.cnt, 0)::int AS all_scope_count
        FROM top_tech tt
        CROSS JOIN top_domain td
        LEFT JOIN direct_pairs dp ON dp.technology = tt.name AND dp.domain = td.name
        LEFT JOIN all_pairs ap ON ap.technology = tt.name AND ap.domain = td.name
        ORDER BY tt.name ASC, td.name ASC
      `),
    ]);

    const sr = scopeSummaryRows[0];
    const directOnly = Number(sr?.direct_only_jobs ?? 0);
    const bothVerified = Number(sr?.both_verified_jobs ?? 0);
    const companyOnly = Number(sr?.company_inherited_only_jobs ?? 0);
    const uncategorized = Number(sr?.uncategorized_jobs ?? 0);

    const scopeSummary: MatchScopeBreakdown = {
      totalJobs: Number(sr?.total_jobs ?? 0),
      scopeAllJobs: directOnly + bothVerified + companyOnly,
      scopeJobOnlyJobs: directOnly + bothVerified,
      scopeCompanyOnlyJobs: companyOnly + bothVerified,
      directOnlyJobs: directOnly,
      bothVerifiedJobs: bothVerified,
      companyInheritedOnlyJobs: companyOnly,
      uncategorizedJobs: uncategorized,
    };

    const dimensionScopes: DimensionScopeRow[] = dimensionRows.map((row) => {
      const dOnly = Number(row.direct_only_jobs);
      const both = Number(row.both_verified_jobs);
      const cOnly = Number(row.company_inherited_only_jobs);
      return {
        dimension: row.dimension,
        totalJobs: Number(row.total_jobs),
        scopeAllJobs: dOnly + both + cOnly,
        scopeJobOnlyJobs: dOnly + both,
        scopeCompanyOnlyJobs: cOnly + both,
        directOnlyJobs: dOnly,
        bothVerifiedJobs: both,
        companyInheritedOnlyJobs: cOnly,
        uncoveredJobs: Number(row.uncovered_jobs),
      };
    });

    const categories: CategoryAttributionRow[] = categoryRows.map((row) => ({
      categoryId: row.category_id,
      name: row.name,
      type: row.type,
      totalCompanies: Number(row.total_companies),
      monitorReadyCompanies: Number(row.monitor_ready_companies),
      companiesWithJobs: Number(row.companies_with_jobs),
      scopeAllJobs: Number(row.scope_all_jobs),
      scopeJobOnlyJobs: Number(row.scope_job_only_jobs),
      scopeCompanyOnlyJobs: Number(row.scope_company_only_jobs),
      directOnlyJobs: Number(row.direct_only_jobs),
      bothVerifiedJobs: Number(row.both_verified_jobs),
      companyInheritedOnlyJobs: Number(row.company_inherited_only_jobs),
      titleTaggedJobs: Number(row.title_tagged_jobs),
      skillsTaggedJobs: Number(row.skills_tagged_jobs),
      descriptionTaggedJobs: Number(row.description_tagged_jobs),
    }));

    const technologies = Array.from(new Set(matrixRows.map((r) => r.technology)));
    const domains = Array.from(new Set(matrixRows.map((r) => r.domain)));
    const pairs: TechDomainPair[] = matrixRows.map((r) => ({
      technology: r.technology,
      domain: r.domain,
      directCount: Number(r.direct_count),
      allScopeCount: Number(r.all_scope_count),
    }));

    return {
      generatedAt: new Date().toISOString(),
      jobStatus,
      scopeSummary,
      dimensionScopes,
      categories,
      jobSignalSources: jobSourceRows.map((r) => ({
        source: r.source,
        count: Number(r.count),
      })),
      companySignalSources: companySourceRows.map((r) => ({
        source: r.source,
        count: Number(r.count),
      })),
      techDomainMatrix: {
        technologies,
        domains,
        pairs,
      },
    };
  }
}
