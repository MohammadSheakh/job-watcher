import 'dotenv/config';
import { db, closeDb } from '../src/db.js';
import { isNonJobUrl } from '../src/crawler/generic.js';
import {
  canonicalizeUrlForIdentity,
  isSpecificJobUrl,
  normalizeTitle,
} from '../src/jobs/normalize.js';
import {
  isDisqualifiedTitle,
  isGenericHomepageUrl,
} from '../backend/src/features/job-crawling/services/stale-job-cleanup.service.js';

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help')) {
    console.log(`
Usage: pnpm jobs:cleanup-stale [options]

Scans the database and purges / closes ghost & duplicate jobs matching:
  1. Disqualified or non-role titles ("Meet our team", "Point of Sales (Pos)", etc.)
  2. Generic homepage URL with no description and no deadline
  3. Non-job URLs (/cdn-cgi/, /shop, /login, /about-us, social links, etc.)
  4. Duplicate OPEN jobs per company (same canonical URL or normalized title)
  5. Stale last_seen_at older than 30 days

Options:
  --dry-run       Preview matching jobs without modifying database
  --days=<N>      Number of days threshold for staleness (default: 30)
  --help          Show this help message
`);
    return;
  }

  const dryRun = args.includes('--dry-run');
  const daysArg = args.find((a) => a.startsWith('--days='));
  const staleDays = daysArg ? parseInt(daysArg.split('=')[1], 10) : 30;
  const staleCutoff = new Date(Date.now() - staleDays * 24 * 60 * 60 * 1000);

  console.log(
    `[Cleanup] Scanning OPEN jobs (Mode: ${dryRun ? 'DRY RUN (preview only)' : 'LIVE EXECUTION'}, Stale cutoff: ${staleDays} days)...`,
  );

  const query = `
    SELECT 
      j.id,
      j.company_id,
      j.title,
      j.description,
      j.location,
      j.application_url,
      j.application_deadline,
      j.last_seen_at,
      c.website_url,
      c.career_url
    FROM jobs j
    LEFT JOIN companies c ON j.company_id = c.id
    WHERE j.status = 'OPEN'
    ORDER BY j.last_seen_at DESC, j.id DESC
  `;

  const result = await db.query<{
    id: string;
    company_id: string;
    title: string;
    description: string | null;
    location: string | null;
    application_url: string | null;
    application_deadline: Date | null;
    last_seen_at: Date | null;
    website_url: string | null;
    career_url: string | null;
  }>(query);

  const openJobs = result.rows;
  console.log(`Found ${openJobs.length} OPEN jobs to evaluate.`);

  const reasonMap = new Map<string, { companyId: string; title: string; reasons: string[] }>();
  const addReason = (job: (typeof openJobs)[number], reason: string) => {
    const entry = reasonMap.get(job.id) ?? {
      companyId: job.company_id,
      title: job.title,
      reasons: [],
    };
    if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
    reasonMap.set(job.id, entry);
  };

  let disqualifiedTitleCount = 0;
  let genericHomepageCount = 0;
  let nonJobUrlCount = 0;
  let duplicateCount = 0;
  let staleTimestampCount = 0;

  const surviving: typeof openJobs = [];

  for (const job of openJobs) {
    let flagged = false;

    if (isDisqualifiedTitle(job.title)) {
      addReason(job, 'DISQUALIFIED_TITLE');
      disqualifiedTitleCount += 1;
      flagged = true;
    }

    const isHomepage = isGenericHomepageUrl(job.application_url, job.website_url);
    const hasNoContent = !job.description || !job.description.trim();
    const hasNoDeadline = !job.application_deadline;
    if (isHomepage && hasNoContent && hasNoDeadline) {
      addReason(job, 'GENERIC_HOMEPAGE_WITHOUT_CONTENT');
      genericHomepageCount += 1;
      flagged = true;
    } else if (job.application_url) {
      const refSource = job.career_url || job.website_url || job.application_url;
      if (isNonJobUrl(job.application_url, refSource)) {
        addReason(job, 'NON_JOB_URL');
        nonJobUrlCount += 1;
        flagged = true;
      }
    }

    if (job.last_seen_at && new Date(job.last_seen_at).getTime() < staleCutoff.getTime()) {
      addReason(job, `STALE_TIMESTAMP_>${staleDays}D`);
      staleTimestampCount += 1;
      flagged = true;
    }

    if (!flagged) surviving.push(job);
  }

  const ranked = [...surviving].sort((a, b) => {
    const score = (j: (typeof openJobs)[number]) =>
      (j.description ? 4 : 0) +
      (j.application_deadline ? 2 : 0) +
      (j.location ? 1 : 0) +
      (j.application_url &&
      isSpecificJobUrl(j.application_url, j.career_url, j.website_url, j.career_url)
        ? 8
        : 0);
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return (
      (b.last_seen_at ? new Date(b.last_seen_at).getTime() : 0) -
      (a.last_seen_at ? new Date(a.last_seen_at).getTime() : 0)
    );
  });

  const seenSpecificUrl = new Set<string>();
  const seenCompanyTitle = new Map<string, Set<string>>();

  for (const job of ranked) {
    const titleKey = `${job.company_id}|${normalizeTitle(job.title).toLowerCase()}`;
    const appUrl = job.application_url ?? '';
    const identityUrl = appUrl ? canonicalizeUrlForIdentity(appUrl) : '';
    const isSpecific = appUrl
      ? isSpecificJobUrl(appUrl, job.career_url, job.website_url, job.career_url)
      : false;

    let isDup = false;
    if (isSpecific && identityUrl) {
      const urlKey = `${job.company_id}|${identityUrl}`;
      if (seenSpecificUrl.has(urlKey)) isDup = true;
      else seenSpecificUrl.add(urlKey);
    }

    const existingUrls = seenCompanyTitle.get(titleKey);
    if (!isDup && existingUrls) {
      if (existingUrls.has(identityUrl) || !isSpecific) isDup = true;
    }

    if (isDup) {
      addReason(job, 'DUPLICATE_OPEN_JOB');
      duplicateCount += 1;
    } else {
      const set = existingUrls ?? new Set<string>();
      set.add(identityUrl);
      seenCompanyTitle.set(titleKey, set);
    }
  }

  const toClose = Array.from(reasonMap.entries()).map(([id, info]) => ({ id, ...info }));

  console.log('\n=================== CLEANUP SUMMARY ===================');
  console.log(`Total OPEN Jobs Scanned:            ${openJobs.length}`);
  console.log(`Disqualified Title Matches:         ${disqualifiedTitleCount}`);
  console.log(`Generic Homepage (No-Content) Hits: ${genericHomepageCount}`);
  console.log(`Non-Job URL Matches:                ${nonJobUrlCount}`);
  console.log(`Duplicate OPEN Job Hits:            ${duplicateCount}`);
  console.log(`Stale Timestamp (> ${staleDays}d) Hits:       ${staleTimestampCount}`);
  console.log(`-------------------------------------------------------`);
  console.log(`TOTAL JOBS ${dryRun ? 'TO BE CLOSED' : 'CLOSED'}:               ${toClose.length}`);
  console.log('=======================================================\n');

  if (toClose.length > 0) {
    console.log('Candidate Jobs (first 15):');
    for (const sample of toClose.slice(0, 15)) {
      console.log(
        ` - [ID ${sample.id}] [${sample.companyId}] "${sample.title}" => [${sample.reasons.join(', ')}]`,
      );
    }
  }

  if (!dryRun && toClose.length > 0) {
    const ids = toClose.map((item) => item.id);
    const chunkSize = 500;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      await db.query(`UPDATE jobs SET status = 'CLOSED' WHERE id = ANY($1::bigint[])`, [chunk]);
    }
    console.log(`\nDatabase updated. ${toClose.length} jobs marked CLOSED.`);
  } else if (dryRun) {
    console.log(
      '\nDry run completed. No rows were modified. Run without --dry-run to apply changes.',
    );
  } else {
    console.log('\nDatabase is already clean. No ghost or duplicate jobs detected.');
  }
}

main()
  .catch((err) => {
    console.error('Cleanup failed:', err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
