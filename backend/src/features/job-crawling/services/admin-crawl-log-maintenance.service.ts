import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@app/database';
import { PurgeCrawlLogsDto } from '../dto/purge-crawl-logs.dto.js';

export interface CrawlLogMaintenancePreview {
  totalLogs: number;
  linkedLogs: number;
  unlinkedLogs: number;
  successLogs: number;
  failureLogs: number;
  companiesWithLogs: number;
}

export interface PurgeCrawlLogsResult {
  success: boolean;
  affectedCount: number;
  totalLogsBefore: number;
  linkedLogsBefore: number;
  totalLogsAfter: number;
  durationMs: number;
  timestamp: string;
  message: string;
}

/**
 * Enterprise service managing permanent hard-deletion of crawl execution audit logs.
 * Enforces transaction safety, live impact telemetry, audit logging, and strict confirmation checks.
 */
@Injectable()
export class AdminCrawlLogMaintenanceService {
  private readonly logger = new Logger(AdminCrawlLogMaintenanceService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Pre-execution impact analysis detailing all crawl_logs records (linked and unlinked)
   * that will be permanently purged.
   */
  async getPreview(): Promise<CrawlLogMaintenancePreview> {
    const [totalLogs, linkedLogs, successLogs, failureLogs, companiesWithLogs] = await Promise.all([
      this.prisma.crawlLog.count(),
      this.prisma.crawlLog.count({ where: { company_id: { not: null } } }),
      this.prisma.crawlLog.count({ where: { success: true } }),
      this.prisma.crawlLog.count({ where: { success: false } }),
      this.prisma.company.count({ where: { crawl_logs: { some: {} } } }),
    ]);

    return {
      totalLogs,
      linkedLogs,
      unlinkedLogs: Math.max(0, totalLogs - linkedLogs),
      successLogs,
      failureLogs,
      companiesWithLogs,
    };
  }

  /**
   * Hard Delete: permanently deletes every record from crawl_logs inside a transaction.
   * Companies, jobs, categories, candidates, and notification history remain untouched.
   */
  async hardDeleteAll(dto: PurgeCrawlLogsDto): Promise<PurgeCrawlLogsResult> {
    if (dto.confirmation !== 'CONFIRM_HARD_DELETE') {
      throw new BadRequestException(
        'Safety verification failed: Confirmation token must match "CONFIRM_HARD_DELETE".',
      );
    }

    const startTime = Date.now();
    const [totalBefore, linkedBefore] = await Promise.all([
      this.prisma.crawlLog.count(),
      this.prisma.crawlLog.count({ where: { company_id: { not: null } } }),
    ]);

    const deleteResult = await this.prisma.$transaction(
      async (tx) => {
        return tx.crawlLog.deleteMany({});
      },
      { timeout: 60000 },
    );

    const durationMs = Date.now() - startTime;
    this.logger.error(
      `[ENTERPRISE AUDIT CRITICAL] Admin executed CRAWL LOGS HARD PURGE: ${deleteResult.count} crawl logs permanently deleted in ${durationMs}ms. Database crawl_logs reset to 0.`,
    );

    return {
      success: true,
      affectedCount: deleteResult.count,
      totalLogsBefore: totalBefore,
      linkedLogsBefore: linkedBefore,
      totalLogsAfter: 0,
      durationMs,
      timestamp: new Date().toISOString(),
      message: `Successfully purged ${deleteResult.count} crawl log(s) from the database. Companies, jobs, categories, and candidate records remain preserved.`,
    };
  }
}
