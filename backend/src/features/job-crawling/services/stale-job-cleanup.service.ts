import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@app/database';
import { isNonJobUrl } from '../domain/career-page.parser.js';
import {
  canonicalizeUrlForIdentity,
  isSpecificJobUrl,
  normalizeTitle,
} from '../domain/normalize.js';

const DISQUALIFIED_TITLE_PATTERNS = [
  /\b(we are|we're|join us|looking for|our team|about us|who we are|what we do|requirements|responsibilities|benefits|perks|founded by|meet our|our culture)\b/i,
  /(?<!\b(?:sr|jr|asst|assoc|dept|mgr|exec|rep|eng|dev|st|dr|mr|ms|prof|no|inc|ltd|co))\.\s+[A-Za-z]|[!?]\s+[A-Za-z]/i, // Multiple sentences
  /\b(privacy policy|terms of service|all rights reserved|cookie policy|contact us|learn more|read more|see details|click here|apply now|why join us|view all jobs|job details)\b/i,
  /\b(management system|point of sales?|knowledge network|developer center|product support|customer support portal|talk to sales|get in touch|book a demo|request a demo|submit new support tickets)\b/i,
];

const VALID_ROLE_NOUN =
  /\b(engineer|developer|programmer|architect|designer|manager|director|head|lead|principal|intern|trainee|apprentice|executive|officer|analyst|specialist|consultant|advisor|administrator|coordinator|representative|associate|assistant|accountant|auditor|recruiter|controller|technician|operator|supervisor|strategist|planner|writer|copywriter|editor|producer|researcher|scientist|scrum master|product owner|tester|devops|qa|sre)\b/i;

export function isDisqualifiedTitle(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 90) return true;
  if (DISQUALIFIED_TITLE_PATTERNS.some((pattern) => pattern.test(trimmed))) return true;
  if (!VALID_ROLE_NOUN.test(trimmed)) return true;
  return false;
}

export function isGenericHomepageUrl(
  applicationUrl: string | null | undefined,
  companyWebsite: string | null | undefined,
): boolean {
  if (!applicationUrl || !applicationUrl.trim()) return true;

  try {
    const appUrl = new URL(applicationUrl);
    const path = appUrl.pathname.replace(/\/+$/, '');
    if ((path === '' || path === '/') && !appUrl.hash) {
      return true;
    }

    if (companyWebsite) {
      try {
        const siteUrl = new URL(companyWebsite);
        if (
          appUrl.hostname.toLowerCase() === siteUrl.hostname.toLowerCase() &&
          (path === '' || path === '/') &&
          !appUrl.hash
        ) {
          return true;
        }
      } catch {
        // Ignored
      }
    }

    return false;
  } catch {
    return false;
  }
}

export interface CleanupResult {
  totalOpenScanned: number;
  disqualifiedTitleCount: number;
  genericHomepageCount: number;
  nonJobUrlCount: number;
  duplicateCount: number;
  staleTimestampCount: number;
  totalClosed: number;
  dryRun: boolean;
  sampleClosed: Array<{
    id: string;
    companyId: string;
    title: string;
    reasons: string[];
  }>;
}

@Injectable()
export class StaleJobCleanupService {
  private readonly logger = new Logger(StaleJobCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async cleanup(options: { dryRun?: boolean; staleDays?: number } = {}): Promise<CleanupResult> {
    const dryRun = options.dryRun ?? false;
    const staleDays = options.staleDays ?? 30;
    const staleCutoff = new Date(Date.now() - staleDays * 24 * 60 * 60 * 1000);

    const openJobs = await this.prisma.job.findMany({
      where: {
        status: 'OPEN',
      },
      orderBy: [{ last_seen_at: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        companyId: true,
        title: true,
        description: true,
        location: true,
        application_url: true,
        application_deadline: true,
        last_seen_at: true,
        company: {
          select: {
            website_url: true,
            careerUrl: true,
          },
        },
      },
    });

    const reasonMap = new Map<bigint, { companyId: string; title: string; reasons: string[] }>();
    const addReason = (job: (typeof openJobs)[number], reason: string) => {
      const entry = reasonMap.get(job.id) ?? {
        companyId: job.companyId,
        title: job.title,
        reasons: [] as string[],
      };
      if (!entry.reasons.includes(reason)) entry.reasons.push(reason);
      reasonMap.set(job.id, entry);
    };

    let disqualifiedTitleCount = 0;
    let genericHomepageCount = 0;
    let nonJobUrlCount = 0;
    let duplicateCount = 0;
    let staleTimestampCount = 0;

    const survivingJobs: typeof openJobs = [];

    for (const job of openJobs) {
      let flagged = false;

      if (isDisqualifiedTitle(job.title)) {
        addReason(job, 'DISQUALIFIED_TITLE');
        disqualifiedTitleCount += 1;
        flagged = true;
      }

      const isHomepage = isGenericHomepageUrl(job.application_url, job.company?.website_url);
      const hasNoContent = !job.description || !job.description.trim();
      const hasNoDeadline = !job.application_deadline;
      if (isHomepage && hasNoContent && hasNoDeadline) {
        addReason(job, 'GENERIC_HOMEPAGE_WITHOUT_CONTENT');
        genericHomepageCount += 1;
        flagged = true;
      } else if (job.application_url) {
        const refSource = job.company?.careerUrl || job.company?.website_url || job.application_url;
        if (isNonJobUrl(job.application_url, refSource)) {
          addReason(job, 'NON_JOB_URL');
          nonJobUrlCount += 1;
          flagged = true;
        }
      }

      if (job.last_seen_at && job.last_seen_at.getTime() < staleCutoff.getTime()) {
        addReason(job, `STALE_TIMESTAMP_>${staleDays}D`);
        staleTimestampCount += 1;
        flagged = true;
      }

      if (!flagged) survivingJobs.push(job);
    }

    // Detect duplicates among surviving OPEN jobs (newest/most recently seen first, preferring richer content)
    const ranked = [...survivingJobs].sort((a, b) => {
      const aScore =
        (a.description ? 4 : 0) +
        (a.application_deadline ? 2 : 0) +
        (a.location ? 1 : 0) +
        (a.application_url &&
        isSpecificJobUrl(
          a.application_url,
          a.company?.careerUrl,
          a.company?.website_url,
          a.company?.careerUrl,
        )
          ? 8
          : 0);
      const bScore =
        (b.description ? 4 : 0) +
        (b.application_deadline ? 2 : 0) +
        (b.location ? 1 : 0) +
        (b.application_url &&
        isSpecificJobUrl(
          b.application_url,
          b.company?.careerUrl,
          b.company?.website_url,
          b.company?.careerUrl,
        )
          ? 8
          : 0);
      if (bScore !== aScore) return bScore - aScore;
      return (b.last_seen_at?.getTime() ?? 0) - (a.last_seen_at?.getTime() ?? 0);
    });

    const seenSpecificUrl = new Map<string, bigint>();
    const seenCompanyTitle = new Map<string, Set<string>>();

    for (const job of ranked) {
      const titleKey = `${job.companyId}|${normalizeTitle(job.title).toLowerCase()}`;
      const appUrl = job.application_url ?? '';
      const identityUrl = appUrl ? canonicalizeUrlForIdentity(appUrl) : '';
      const isSpecific = appUrl
        ? isSpecificJobUrl(
            appUrl,
            job.company?.careerUrl,
            job.company?.website_url,
            job.company?.careerUrl,
          )
        : false;

      let isDup = false;
      if (isSpecific && identityUrl) {
        const urlKey = `${job.companyId}|${identityUrl}`;
        if (seenSpecificUrl.has(urlKey)) {
          isDup = true;
        } else {
          seenSpecificUrl.set(urlKey, job.id);
        }
      }

      const existingUrlsForTitle = seenCompanyTitle.get(titleKey);
      if (!isDup && existingUrlsForTitle) {
        if (existingUrlsForTitle.has(identityUrl) || !isSpecific) {
          isDup = true;
        }
      }

      if (isDup) {
        addReason(job, 'DUPLICATE_OPEN_JOB');
        duplicateCount += 1;
      } else {
        const set = existingUrlsForTitle ?? new Set<string>();
        set.add(identityUrl);
        seenCompanyTitle.set(titleKey, set);
      }
    }

    const toClose = Array.from(reasonMap.entries()).map(([id, data]) => ({
      id,
      ...data,
    }));

    if (!dryRun && toClose.length > 0) {
      const ids = toClose.map((item) => item.id);
      const chunkSize = 500;
      for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize);
        await this.prisma.job.updateMany({
          where: {
            id: { in: chunk },
          },
          data: {
            status: 'CLOSED',
          },
        });
      }
    }

    return {
      totalOpenScanned: openJobs.length,
      disqualifiedTitleCount,
      genericHomepageCount,
      nonJobUrlCount,
      duplicateCount,
      staleTimestampCount,
      totalClosed: toClose.length,
      dryRun,
      sampleClosed: toClose.slice(0, 15).map((j) => ({
        id: j.id.toString(),
        companyId: j.companyId,
        title: j.title,
        reasons: j.reasons,
      })),
    };
  }
}
