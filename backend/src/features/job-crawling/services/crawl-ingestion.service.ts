import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/database';
import { classifyJobCategories } from '../domain/job-category-classifier.js';
import { parseCareerPage } from '../domain/career-page.parser.js';
import {
  canonicalizeUrlForIdentity,
  createJobHash,
  isSpecificJobUrl,
  normalizeLocation,
  normalizeTitle,
} from '../domain/normalize.js';
import type { CareerPage, CrawlResult, CrawledJob } from '../domain/types.js';

interface ExistingCompanyJobRow {
  id?: bigint;
  jobHash: string;
  title?: string;
  location?: string | null;
  application_url?: string | null;
  description?: string | null;
  application_deadline?: Date | null;
  status?: string;
}

/** Persists a parsed career page atomically; fetching and scheduling belong to the caller. */
@Injectable()
export class CrawlIngestionService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Parse before opening the transaction (or ingest pre-parsed CrawlResult directly).
   * Upsert at most 150 jobs using legacy hashes,
   * then commit the company check timestamp and success log with the same writes.
   * An empty/no-openings result never closes existing jobs after one missing crawl.
   */
  async ingest(companyId: string, pageOrResult: CareerPage | CrawlResult) {
    const result: CrawlResult =
      'jobs' in pageOrResult ? pageOrResult : parseCareerPage(companyId, pageOrResult);
    const checkedAt = new Date();
    let jobsCreated = 0;
    let jobsUpdated = 0;
    let jobsClosed = 0;
    await this.prisma.$transaction(
      async (transaction) => {
        // Query company first to capture prior crawl timestamp and canonical URLs for reconciliation
        const existingCompany = await transaction.company.findUnique({
          where: { id: companyId },
          select: {
            id: true,
            active: true,
            recommended_action: true,
            last_checked_at: true,
            website_url: true,
            careerUrl: true,
          },
        });
        if (
          !existingCompany ||
          !existingCompany.active ||
          existingCompany.recommended_action !== 'MONITOR_READY'
        ) {
          throw new NotFoundException('Company is not available for monitoring.');
        }
        const prevCheckedAt = existingCompany.last_checked_at;

        await transaction.company.update({
          where: { id: companyId },
          data: {
            last_checked_at: checkedAt,
            crawl_failed: false,
            crawl_failure_count: 0,
            last_crawl_error: null,
            last_crawl_failed_at: null,
          },
        });
        const existingJobRows = (await transaction.job.findMany({
          where: { companyId },
          select: {
            id: true,
            jobHash: true,
            title: true,
            location: true,
            application_url: true,
            description: true,
            application_deadline: true,
            status: true,
          },
        })) as ExistingCompanyJobRow[];

        const byHash = new Map<string, ExistingCompanyJobRow>();
        const bySpecificUrl = new Map<string, ExistingCompanyJobRow[]>();
        const byTitle = new Map<string, ExistingCompanyJobRow[]>();

        const registerExisting = (row: ExistingCompanyJobRow) => {
          byHash.set(row.jobHash, row);
          if (row.application_url) {
            const specific = isSpecificJobUrl(
              row.application_url,
              result.finalUrl,
              existingCompany.website_url,
              existingCompany.careerUrl,
            );
            if (specific) {
              const urlKey = canonicalizeUrlForIdentity(row.application_url);
              const list = bySpecificUrl.get(urlKey) ?? [];
              list.push(row);
              bySpecificUrl.set(urlKey, list);
            }
          }
          if (row.title) {
            const titleKey = normalizeTitle(row.title).toLowerCase();
            const list = byTitle.get(titleKey) ?? [];
            list.push(row);
            byTitle.set(titleKey, list);
          }
        };

        for (const row of existingJobRows) registerExisting(row);

        const findMatchingExisting = (
          job: CrawledJob,
          jobHash: string,
        ): ExistingCompanyJobRow | undefined => {
          const directHashMatch = byHash.get(jobHash);
          if (directHashMatch) return directHashMatch;

          const titleKey = normalizeTitle(job.title).toLowerCase();
          const urlKey = canonicalizeUrlForIdentity(job.applicationUrl);
          const incomingIsSpecific = isSpecificJobUrl(
            job.applicationUrl,
            job.sourceUrl ?? result.finalUrl,
            existingCompany.website_url,
            existingCompany.careerUrl,
          );

          if (incomingIsSpecific) {
            const urlMatches = bySpecificUrl.get(urlKey) ?? [];
            if (urlMatches.length === 1) return urlMatches[0];
            if (urlMatches.length > 1) {
              const titleMatch = urlMatches.find(
                (r) => r.title && normalizeTitle(r.title).toLowerCase() === titleKey,
              );
              if (titleMatch) return titleMatch;
              return urlMatches.find((r) => r.status === 'OPEN') ?? urlMatches[0];
            }
          }

          const titleMatches = byTitle.get(titleKey) ?? [];
          for (const candidate of titleMatches) {
            if (!candidate.application_url) return candidate;
            const candidateUrlKey = canonicalizeUrlForIdentity(candidate.application_url);
            const candidateIsSpecific = isSpecificJobUrl(
              candidate.application_url,
              result.finalUrl,
              existingCompany.website_url,
              existingCompany.careerUrl,
            );
            if (candidateUrlKey === urlKey || !incomingIsSpecific || !candidateIsSpecific) {
              return candidate;
            }
          }

          return undefined;
        };

        jobsCreated = 0;
        jobsUpdated = 0;
        const touchedIds = new Set<string>();

        const allCategories = transaction.category
          ? await transaction.category.findMany({ select: { id: true, name: true } })
          : [];
        const categoryLookup = new Map<string, bigint>(
          allCategories.map((c: { id: bigint; name: string }) => [c.name.toLowerCase(), c.id]),
        );

        for (const job of result.jobs) {
          const isExpiredDeadline =
            job.deadline !== undefined &&
            job.deadline !== null &&
            job.deadline.getTime() < checkedAt.getTime();
          const status = isExpiredDeadline ? 'CLOSED' : 'OPEN';
          const normalizedTitle = normalizeTitle(job.title);
          const normalizedLoc = normalizeLocation(job.location) ?? null;
          const jobHash = createJobHash(job);
          const existing = findMatchingExisting(job, jobHash);

          const classification = classifyJobCategories({
            title: job.title,
            description: job.description ?? existing?.description,
          });

          const incomingIsSpecific = isSpecificJobUrl(
            job.applicationUrl,
            job.sourceUrl ?? result.finalUrl,
            existingCompany.website_url,
            existingCompany.careerUrl,
          );
          const existingIsSpecific =
            existing?.application_url &&
            isSpecificJobUrl(
              existing.application_url,
              result.finalUrl,
              existingCompany.website_url,
              existingCompany.careerUrl,
            );

          const resolvedApplicationUrl =
            existing?.application_url && existingIsSpecific && !incomingIsSpecific
              ? existing.application_url
              : job.applicationUrl;

          const values = {
            title: normalizedTitle,
            location: normalizedLoc,
            application_url: resolvedApplicationUrl,
            application_deadline: job.deadline ?? null,
            status,
            last_seen_at: checkedAt,
          };

          let savedId: bigint | undefined;

          if (existing) {
            const touchKey = existing.id !== undefined ? existing.id.toString() : existing.jobHash;
            if (!touchedIds.has(touchKey)) {
              touchedIds.add(touchKey);
              jobsUpdated += 1;
            }

            const updateData = {
              ...values,
              location: normalizedLoc ?? existing.location ?? undefined,
              application_deadline: job.deadline ?? undefined,
              description: job.description ?? undefined,
              ...(classification.skills.length ? { skills: classification.skills.join(', ') } : {}),
            };

            if (existing.id !== undefined && transaction.job.update) {
              const updated = await transaction.job.update({
                where: { id: existing.id },
                data: updateData,
                select: { id: true },
              });
              savedId = updated?.id ?? existing.id;
            } else {
              const upserted = await transaction.job.upsert({
                where: { jobHash: existing.jobHash },
                create: {
                  ...values,
                  companyId,
                  jobHash: existing.jobHash,
                  description: job.description ?? null,
                  skills: classification.skills.length ? classification.skills.join(', ') : null,
                  first_seen_at: checkedAt,
                },
                update: updateData,
                select: { id: true },
              });
              savedId = upserted?.id;
            }
          } else {
            jobsCreated += 1;
            const created = await transaction.job.upsert({
              where: { jobHash },
              create: {
                ...values,
                companyId,
                jobHash,
                description: job.description ?? null,
                skills: classification.skills.length ? classification.skills.join(', ') : null,
                first_seen_at: checkedAt,
              },
              update: {
                ...values,
                application_deadline: job.deadline ?? undefined,
                description: job.description ?? undefined,
                ...(classification.skills.length
                  ? { skills: classification.skills.join(', ') }
                  : {}),
              },
              select: { id: true },
            });
            savedId = created?.id;
            registerExisting({
              id: savedId,
              jobHash,
              title: normalizedTitle,
              location: normalizedLoc,
              application_url: resolvedApplicationUrl,
              description: job.description ?? null,
              application_deadline: job.deadline ?? null,
              status,
            });
          }

          if (savedId && transaction.jobCategory) {
            const categoryInserts = classification.categories
              .map((c) => {
                const categoryId = categoryLookup.get(c.name.toLowerCase());
                if (!categoryId) return null;
                return {
                  jobId: savedId,
                  categoryId,
                  source: c.source,
                };
              })
              .filter(
                (
                  c,
                ): c is {
                  jobId: bigint;
                  categoryId: bigint;
                  source: 'title' | 'description' | 'skills';
                } => c !== null,
              );

            if (categoryInserts.length > 0) {
              await transaction.jobCategory.deleteMany({
                where: { jobId: savedId },
              });
              await transaction.jobCategory.createMany({
                data: categoryInserts,
                skipDuplicates: true,
              });
            }
          }
        }

        jobsClosed = 0;
        // Reconciliation Sweep:
        // If this company has a prior check timestamp (prevCheckedAt), any job whose last_seen_at
        // is older than prevCheckedAt was absent in BOTH the prior crawl and today's crawl (2 consecutive strikes).
        // Automatically close it to eliminate ghost vacancies.
        if (prevCheckedAt) {
          const reconcile = await transaction.job.updateMany({
            where: {
              companyId,
              status: 'OPEN',
              last_seen_at: { lt: prevCheckedAt },
            },
            data: {
              status: 'CLOSED',
            },
          });
          jobsClosed += reconcile.count;
        }

        // If the career page explicitly declared no current openings, close any jobs not seen today
        if (result.noOpeningsSignal) {
          const reconcileNoOpenings = await transaction.job.updateMany({
            where: {
              companyId,
              status: 'OPEN',
              last_seen_at: { lt: checkedAt },
            },
            data: {
              status: 'CLOSED',
            },
          });
          jobsClosed += reconcileNoOpenings.count;
        }

        const actionTaken =
          jobsClosed > 0 ? `MONITOR_READY (${jobsClosed} closed)` : 'MONITOR_READY';

        await transaction.crawlLog.create({
          data: {
            company_id: companyId,
            checked_at: checkedAt,
            success: true,
            jobs_found: result.jobs.length,
            http_status: result.httpStatus,
            duration_ms: result.durationMs ?? null,
            crawler_type: result.crawlerType ?? 'Generic HTML',
            jobs_created: jobsCreated,
            jobs_updated: jobsUpdated + jobsClosed,
            action_taken: actionTaken,
          },
        });
      },
      { maxWait: 5000, timeout: 30000 },
    );
    return {
      companyId,
      jobsFound: result.jobs.length,
      jobsCreated,
      jobsUpdated,
      jobsClosed,
      checkedAt: checkedAt.toISOString(),
      finalUrl: result.finalUrl,
      httpStatus: result.httpStatus,
      pageHash: result.pageHash,
      noOpeningsSignal: result.noOpeningsSignal,
      durationMs: result.durationMs,
      crawlerType: result.crawlerType ?? 'Generic HTML',
    };
  }

  /** Record sanitized diagnostics and suggested follow-up; company workflow state is not changed. */
  async recordFailure(
    companyId: string,
    message: string,
    options?: {
      httpStatus?: number;
      durationMs?: number;
      crawlerType?: string;
      actionTaken?: string;
    },
  ): Promise<void> {
    const checkedAt = new Date();
    let actionTaken = options?.actionTaken;
    if (!actionTaken) {
      if (
        options?.httpStatus === 403 ||
        /challenge|captcha|cloudflare|waf|access denied/i.test(message)
      ) {
        actionTaken = 'CUSTOM_ADAPTER_REQUIRED';
      } else if (options?.httpStatus === 404 || /404|not found/i.test(message)) {
        actionTaken = 'FIND_CAREER_PAGE';
      } else {
        actionTaken = 'RETRY_LATER';
      }
    }

    const sanitizedError = message.trim().slice(0, 2000) || 'Career page could not be processed.';

    await this.prisma.$transaction(async (transaction) => {
      const company = await transaction.company.updateMany({
        where: { id: companyId },
        data: {
          last_checked_at: checkedAt,
          crawl_failed: true,
          crawl_failure_count: { increment: 1 },
          last_crawl_error: sanitizedError,
          last_crawl_failed_at: checkedAt,
        },
      });
      if (company.count !== 1) throw new NotFoundException('Company was not found.');
      await transaction.crawlLog.create({
        data: {
          company_id: companyId,
          checked_at: checkedAt,
          success: false,
          jobs_found: 0,
          http_status: options?.httpStatus ?? null,
          duration_ms: options?.durationMs ?? null,
          crawler_type: options?.crawlerType ?? 'Generic HTML',
          jobs_created: 0,
          jobs_updated: 0,
          action_taken: actionTaken,
          error: sanitizedError,
        },
      });
    });
  }
}
