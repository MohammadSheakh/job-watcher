import { db } from '../db.js';

export interface RecordCrawlLogInput {
  companyId: string;
  success: boolean;
  jobsFound: number;
  httpStatus?: number;
  durationMs?: number;
  crawlerType?: string;
  jobsCreated?: number;
  jobsUpdated?: number;
  actionTaken?: string;
  error?: string;
}

export async function recordCrawlLog(input: RecordCrawlLogInput): Promise<void> {
  try {
    await db.query(
      `
      INSERT INTO crawl_logs (
        company_id,
        success,
        jobs_found,
        http_status,
        duration_ms,
        crawler_type,
        jobs_created,
        jobs_updated,
        action_taken,
        error
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    `,
      [
        input.companyId,
        input.success,
        input.jobsFound,
        input.httpStatus ?? null,
        input.durationMs ?? null,
        input.crawlerType ?? null,
        input.jobsCreated ?? null,
        input.jobsUpdated ?? null,
        input.actionTaken ?? null,
        input.error ?? null,
      ],
    );
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== '42703') throw err;
    await db.query(
      `
      INSERT INTO crawl_logs (company_id, success, jobs_found, error)
      VALUES ($1, $2, $3, $4)
    `,
      [input.companyId, input.success, input.jobsFound, input.error ?? null],
    );
  }
}
