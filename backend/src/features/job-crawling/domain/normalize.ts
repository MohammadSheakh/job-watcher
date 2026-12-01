import crypto from 'node:crypto';
import type { CrawledJob } from './types.js';

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'trk',
  'ref',
  'referrer',
  'source',
  '_ga',
  '_gl',
  'gh_src',
]);

const GENERIC_CAREER_LISTING_PATH =
  /^\/(?:[a-z]{2}(?:_[A-Z]{2})?\/)?(?:jobs?|careers?|career|openings?|vacancies|positions?|find-a-job|join-us|work-with-us)$/i;

const JOB_QUERY_PARAM_HINT =
  /^(?:job_?id|id|gh_jid|vacancy_?id|opening_?id|position_?id|req|posting)$/i;

export function normalizeWhitespace(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

export function normalizeTitle(value: string): string {
  return normalizeWhitespace(value)
    .replace(/^[•\-*–—|]+\s*/, '')
    .replace(
      /\s*(?:application\s+deadline|deadline|apply\s+(?:before|by)|last\s+date(?:\s+of\s+application)?)\s*:.*$/i,
      '',
    )
    .replace(/\s*[|·]\s*(apply now|view details?|details?)$/i, '')
    .trim();
}

export function canonicalizeUrl(value: string): string {
  const url = new URL(value);
  url.hash = '';

  for (const key of TRACKING_QUERY_PARAMS) url.searchParams.delete(key);
  url.searchParams.sort();

  if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString();
}

/**
 * Produces a canonical identity URL for deduplication across www/non-www,
 * http/https, tracking query params, and query parameter ordering.
 */
export function canonicalizeUrlForIdentity(value: string): string {
  try {
    const url = new URL(canonicalizeUrl(value));
    url.protocol = 'https:';
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');
    return url.toString().toLowerCase();
  } catch {
    return value.trim().toLowerCase();
  }
}

/**
 * Returns true if the URL points to a specific job posting/detail target rather than
 * a company homepage or generic career listing root.
 */
export function isSpecificJobUrl(
  applicationUrl: string,
  sourceUrl?: string | null,
  companyWebsite?: string | null,
  companyCareerUrl?: string | null,
): boolean {
  try {
    const url = new URL(applicationUrl);
    const hasJobQuery = Array.from(url.searchParams.keys()).some((k) =>
      JOB_QUERY_PARAM_HINT.test(k),
    );
    const hasJobHash = /^#(?:role|job|position|opening|vacancy|req)-?[a-z0-9_-]+$/i.test(url.hash);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path === '/' && !hasJobQuery && !hasJobHash) return false;

    const appIdentity = canonicalizeUrlForIdentity(applicationUrl);
    for (const ref of [sourceUrl, companyWebsite, companyCareerUrl]) {
      if (ref && canonicalizeUrlForIdentity(ref) === appIdentity && !hasJobHash) {
        return false;
      }
    }

    if (GENERIC_CAREER_LISTING_PATH.test(path) && !hasJobQuery && !hasJobHash) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function normalizeLocation(value: string | undefined): string | undefined {
  const normalized = normalizeWhitespace(value);
  return normalized || undefined;
}

/** Preserve legacy hash identity so imported jobs update instead of duplicating. */
export function createJobHash(
  job: Pick<CrawledJob, 'companyId' | 'title' | 'location' | 'applicationUrl'>,
): string {
  const payload = [
    job.companyId.toLowerCase(),
    normalizeTitle(job.title).toLowerCase(),
    (normalizeLocation(job.location) ?? '').toLowerCase(),
    canonicalizeUrl(job.applicationUrl).toLowerCase(),
  ].join('|');

  return crypto.createHash('sha256').update(payload).digest('hex');
}
