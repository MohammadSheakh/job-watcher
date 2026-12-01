import { db } from '../db.js';
import type { CompanyForCrawl } from '../crawler/types.js';

export interface DailyCrawlQueryOptions {
  includeFailed?: boolean;
}

export async function getCompaniesForDailyCrawl(
  limit?: number,
  options?: DailyCrawlQueryOptions,
): Promise<CompanyForCrawl[]> {
  const params: unknown[] = [];
  let limitClause = '';
  const includeFailed = options?.includeFailed === true;
  const failedFilterClause = includeFailed ? '' : 'AND crawl_failed = false';

  if (limit && limit > 0) {
    params.push(limit);
    limitClause = `LIMIT $${params.length}`;
  }

  const result = await db.query<{
    id: string;
    name: string;
    career_url: string;
    website_url: string | null;
    last_checked_at: Date | null;
  }>(
    `
    SELECT id, name, career_url, website_url, last_checked_at
    FROM companies
    WHERE active = true
      AND career_url IS NOT NULL
      AND btrim(career_url) <> ''
      AND recommended_action = 'MONITOR_READY'
      ${failedFilterClause}
    ORDER BY COALESCE(last_checked_at, '1970-01-01'::timestamptz) ASC, id ASC
    ${limitClause}
  `,
    params,
  );

  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    careerUrl: row.career_url,
    websiteUrl: row.website_url,
    lastCheckedAt: row.last_checked_at,
  }));
}

export async function countSkippedFailedCompaniesForDailyCrawl(): Promise<number> {
  const result = await db.query<{ count: string }>(`
    SELECT count(*)::text AS count
    FROM companies
    WHERE active = true
      AND career_url IS NOT NULL
      AND btrim(career_url) <> ''
      AND recommended_action = 'MONITOR_READY'
      AND crawl_failed = true
  `);
  return Number(result.rows[0]?.count ?? 0);
}

export async function markCompanyChecked(companyId: string): Promise<void> {
  await db.query('UPDATE companies SET last_checked_at = now(), updated_at = now() WHERE id = $1', [
    companyId,
  ]);
}

export async function markCompanyCrawlSuccess(companyId: string): Promise<void> {
  await db.query(
    `
    UPDATE companies
    SET last_checked_at = now(),
        updated_at = now(),
        crawl_failed = false,
        crawl_failure_count = 0,
        last_crawl_error = NULL,
        last_crawl_failed_at = NULL
    WHERE id = $1
  `,
    [companyId],
  );
}

export async function markCompanyCrawlFailure(
  companyId: string,
  errorMessage: string,
): Promise<void> {
  const sanitizedError =
    errorMessage.trim().slice(0, 2000) || 'Career page could not be processed.';
  await db.query(
    `
    UPDATE companies
    SET last_checked_at = now(),
        updated_at = now(),
        crawl_failed = true,
        crawl_failure_count = crawl_failure_count + 1,
        last_crawl_error = $2,
        last_crawl_failed_at = now()
    WHERE id = $1
  `,
    [companyId, sanitizedError],
  );
}

export async function getCompaniesForQuickSearch(
  candidateId: number,
  preferredCategories: string | null | undefined,
  limit: number,
): Promise<CompanyForCrawl[]> {
  const categories = (preferredCategories ?? '')
    .split(/[,;|\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const result = await db.query<{ id: string; name: string; career_url: string }>(
    `
    SELECT c.id,c.name,c.career_url
    FROM companies c
    WHERE c.active=true
      AND c.career_url IS NOT NULL
      AND btrim(c.career_url)<>''
      AND c.recommended_action='MONITOR_READY'
    ORDER BY
      CASE WHEN cardinality($1::text[]) = 0 THEN 0 ELSE (
        SELECT count(*)
        FROM company_categories cc
        JOIN categories cat ON cat.id=cc.category_id
        WHERE cc.company_id=c.id AND cat.name=ANY($1::text[])
      ) END DESC,
      COALESCE(c.last_checked_at,'1970-01-01'::timestamptz) ASC,
      c.id ASC
    LIMIT $2
  `,
    [categories, Math.max(1, Math.min(25, limit))],
  );
  return result.rows.map((row) => ({ id: row.id, name: row.name, careerUrl: row.career_url }));
}
