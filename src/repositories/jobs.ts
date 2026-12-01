import { db } from '../db.js';
import type { CrawledJob } from '../crawler/types.js';
import {
  classifyJobCategories,
  type ClassifiedCategory,
} from '../../backend/src/features/job-crawling/domain/job-category-classifier.js';
import {
  canonicalizeUrlForIdentity,
  createJobHash,
  isSpecificJobUrl,
  normalizeLocation,
  normalizeTitle,
} from '../jobs/normalize.js';

export interface UpsertJobResult {
  id: number;
  inserted: boolean;
  jobHash: string;
}

export interface UpsertCompanyContext {
  websiteUrl?: string | null;
  careerUrl?: string | null;
}

interface ExistingJobCandidate {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  application_url: string | null;
  job_hash: string;
  status: string;
}

const CATEGORY_CACHE_TTL_MS = 60_000;
let categoryIdCache: Map<string, string> | null = null;
let categoryIdCacheExpiresAt = 0;

async function getCategoryLookup(): Promise<Map<string, string>> {
  const now = Date.now();
  if (categoryIdCache && now < categoryIdCacheExpiresAt) {
    return categoryIdCache;
  }
  const result = await db.query<{ id: string; name: string }>('SELECT id, name FROM categories');
  const map = new Map<string, string>();
  for (const row of result.rows) {
    map.set(row.name.toLowerCase(), String(row.id));
  }
  categoryIdCache = map;
  categoryIdCacheExpiresAt = now + CATEGORY_CACHE_TTL_MS;
  return map;
}

async function syncJobCategories(jobId: number, categories: ClassifiedCategory[]): Promise<void> {
  if (!categories.length) return;
  try {
    const lookup = await getCategoryLookup();
    const dedup = new Map<string, string>();
    for (const cat of categories) {
      const categoryId = lookup.get(cat.name.toLowerCase());
      if (categoryId && !dedup.has(categoryId)) {
        dedup.set(categoryId, cat.source);
      }
    }
    if (!dedup.size) return;

    const categoryIds = Array.from(dedup.keys());
    const sources = Array.from(dedup.values());
    await db.query('DELETE FROM job_categories WHERE job_id = $1', [jobId]);
    await db.query(
      `
      INSERT INTO job_categories (job_id, category_id, source)
      SELECT $1, unnest($2::bigint[]), unnest($3::text[])
      ON CONFLICT (job_id, category_id) DO UPDATE SET source = EXCLUDED.source
    `,
      [jobId, categoryIds, sources],
    );
  } catch (err) {
    if ((err as { code?: string })?.code === '42P01') return;
    throw err;
  }
}

export async function upsertJob(
  job: CrawledJob,
  companyContext?: UpsertCompanyContext,
): Promise<UpsertJobResult> {
  const jobHash = createJobHash(job);
  const title = normalizeTitle(job.title);
  const location = normalizeLocation(job.location) ?? null;
  const deadline = job.deadline ?? null;
  const isExpired = deadline !== null && deadline.getTime() < Date.now();
  const status = isExpired ? 'CLOSED' : 'OPEN';

  const existingRows = await db.query<ExistingJobCandidate>(
    `
    SELECT id, title, description, location, application_url, job_hash, status
    FROM jobs
    WHERE company_id = $1
    ORDER BY CASE WHEN status = 'OPEN' THEN 0 ELSE 1 END, last_seen_at DESC, id DESC
  `,
    [job.companyId],
  );

  const incomingUrlKey = canonicalizeUrlForIdentity(job.applicationUrl);
  const incomingIsSpecific = isSpecificJobUrl(
    job.applicationUrl,
    job.sourceUrl,
    companyContext?.websiteUrl,
    companyContext?.careerUrl,
  );
  const titleKey = title.toLowerCase();

  let matched: ExistingJobCandidate | undefined = existingRows.rows.find(
    (r) => r.job_hash === jobHash,
  );

  if (!matched && incomingIsSpecific) {
    const urlMatches = existingRows.rows.filter(
      (r) =>
        r.application_url &&
        isSpecificJobUrl(
          r.application_url,
          job.sourceUrl,
          companyContext?.websiteUrl,
          companyContext?.careerUrl,
        ) &&
        canonicalizeUrlForIdentity(r.application_url) === incomingUrlKey,
    );
    if (urlMatches.length === 1) {
      matched = urlMatches[0];
    } else if (urlMatches.length > 1) {
      matched =
        urlMatches.find((r) => normalizeTitle(r.title).toLowerCase() === titleKey) ?? urlMatches[0];
    }
  }

  if (!matched) {
    matched = existingRows.rows.find((r) => {
      if (normalizeTitle(r.title).toLowerCase() !== titleKey) return false;
      if (!r.application_url) return true;
      const existingUrlKey = canonicalizeUrlForIdentity(r.application_url);
      const existingIsSpecific = isSpecificJobUrl(
        r.application_url,
        job.sourceUrl,
        companyContext?.websiteUrl,
        companyContext?.careerUrl,
      );
      return existingUrlKey === incomingUrlKey || !incomingIsSpecific || !existingIsSpecific;
    });
  }

  const classification = classifyJobCategories({
    title,
    description: job.description ?? matched?.description ?? null,
  });
  const extractedSkills = classification.skills.length ? classification.skills.join(', ') : null;

  if (matched) {
    const existingIsSpecific = Boolean(
      matched.application_url &&
      isSpecificJobUrl(
        matched.application_url,
        job.sourceUrl,
        companyContext?.websiteUrl,
        companyContext?.careerUrl,
      ),
    );
    const resolvedUrl =
      existingIsSpecific && !incomingIsSpecific && matched.application_url
        ? matched.application_url
        : job.applicationUrl;

    await db.query(
      `
      UPDATE jobs
      SET title = $2,
          description = COALESCE($3, description),
          location = COALESCE($4, location),
          application_url = $5,
          application_deadline = COALESCE($6, application_deadline),
          last_seen_at = now(),
          status = $7,
          skills = COALESCE($8, skills)
      WHERE id = $1
    `,
      [
        matched.id,
        title,
        job.description ?? null,
        location,
        resolvedUrl,
        deadline,
        status,
        extractedSkills,
      ],
    );

    const savedId = Number(matched.id);
    await syncJobCategories(savedId, classification.categories);

    return {
      id: savedId,
      inserted: false,
      jobHash: matched.job_hash,
    };
  }

  const result = await db.query<{ id: number; inserted: boolean }>(
    `
    INSERT INTO jobs (
      company_id,
      title,
      description,
      location,
      application_url,
      application_deadline,
      first_seen_at,
      last_seen_at,
      status,
      job_hash,
      skills
    ) VALUES ($1, $2, $3, $4, $5, $6, now(), now(), $7, $8, $9)
    ON CONFLICT (job_hash) DO UPDATE SET
      title = EXCLUDED.title,
      description = COALESCE(EXCLUDED.description, jobs.description),
      location = COALESCE(EXCLUDED.location, jobs.location),
      application_url = EXCLUDED.application_url,
      application_deadline = COALESCE(EXCLUDED.application_deadline, jobs.application_deadline),
      last_seen_at = now(),
      status = EXCLUDED.status,
      skills = COALESCE(EXCLUDED.skills, jobs.skills)
    RETURNING id, (xmax = 0) AS inserted
  `,
    [
      job.companyId,
      title,
      job.description ?? null,
      location,
      job.applicationUrl,
      deadline,
      status,
      jobHash,
      extractedSkills,
    ],
  );

  const savedId = Number(result.rows[0].id);
  await syncJobCategories(savedId, classification.categories);

  return {
    id: savedId,
    inserted: result.rows[0].inserted,
    jobHash,
  };
}

export async function reconcileCompanyJobs(
  companyId: string,
  prevCheckedAt: Date | null | undefined,
  checkedAt: Date,
  noOpeningsSignal: boolean,
): Promise<number> {
  let closed = 0;

  if (prevCheckedAt) {
    const res = await db.query(
      `
      UPDATE jobs
      SET status = 'CLOSED'
      WHERE company_id = $1
        AND status = 'OPEN'
        AND last_seen_at < $2
    `,
      [companyId, prevCheckedAt],
    );
    closed += res.rowCount ?? 0;
  }

  if (noOpeningsSignal) {
    const res = await db.query(
      `
      UPDATE jobs
      SET status = 'CLOSED'
      WHERE company_id = $1
        AND status = 'OPEN'
        AND last_seen_at < $2
    `,
      [companyId, checkedAt],
    );
    closed += res.rowCount ?? 0;
  }

  return closed;
}

export interface JobForMatchingRow {
  id: number;
  companyId: string;
  companyName: string;
  companyWebsiteUrl: string | null;
  companyCareerUrl: string | null;
  companyLocation: string | null;
  companyTechStack: string | null;
  companyCategories: string[];
  companySectorCategories: string[];
  title: string;
  description: string | null;
  location: string | null;
  workMode: string | null;
  skills: string | null;
  experience: string | null;
  applicationUrl: string | null;
  firstSeenAt: Date;
}

export async function getOpenJobsForMatching(): Promise<JobForMatchingRow[]> {
  const result = await db.query<{
    id: string | number;
    company_id: string;
    company_name: string;
    company_website_url: string | null;
    company_career_url: string | null;
    company_location: string | null;
    company_tech_stack: string | null;
    company_categories: string[] | null;
    company_sector_categories: string[] | null;
    title: string;
    description: string | null;
    location: string | null;
    work_mode: string | null;
    skills: string | null;
    experience: string | null;
    application_url: string | null;
    first_seen_at: Date;
  }>(`
    SELECT j.id, j.company_id,
           c.name AS company_name,
           c.website_url AS company_website_url,
           c.career_url AS company_career_url,
           c.location AS company_location,
           c.tech_stack AS company_tech_stack,
           COALESCE((
             SELECT array_agg(cat.name ORDER BY cat.name)
             FROM company_categories cc
             JOIN categories cat ON cat.id = cc.category_id
             WHERE cc.company_id = c.id
               AND cat.name <> 'Other'
           ), ARRAY[]::text[]) AS company_categories,
           COALESCE((
             SELECT array_agg(cat.name ORDER BY cat.name)
             FROM company_categories cc
             JOIN categories cat ON cat.id = cc.category_id
             WHERE cc.company_id = c.id
               AND cat.type = 'sector'
           ), ARRAY[]::text[]) AS company_sector_categories,
           j.title, j.description, j.location, j.work_mode, j.skills,
           j.experience, j.application_url, j.first_seen_at
    FROM jobs j
    JOIN companies c ON c.id = j.company_id
    WHERE j.status = 'OPEN'
    ORDER BY j.first_seen_at DESC, j.id DESC
  `);

  return result.rows.map((row) => ({
    id: Number(row.id),
    companyId: row.company_id,
    companyName: row.company_name,
    companyWebsiteUrl: row.company_website_url,
    companyCareerUrl: row.company_career_url,
    companyLocation: row.company_location,
    companyTechStack: row.company_tech_stack,
    companyCategories: row.company_categories ?? [],
    companySectorCategories: row.company_sector_categories ?? [],
    title: row.title,
    description: row.description,
    location: row.location,
    workMode: row.work_mode,
    skills: row.skills,
    experience: row.experience,
    applicationUrl: row.application_url,
    firstSeenAt: row.first_seen_at,
  }));
}
