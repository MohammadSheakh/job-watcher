import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@app/database';
import { BulkDeleteJobsDto } from '../dto/bulk-delete-jobs.dto.js';

export interface JobMaintenancePreview {
  totalJobs: number;
  openJobs: number;
  closedJobs: number;
  associatedCategories: number;
  associatedNotifications: number;
  companiesWithJobs: number;
}

export interface BulkJobOperationResult {
  success: boolean;
  mode: 'soft' | 'hard' | 'restore';
  affectedCount: number;
  openJobsBefore: number;
  totalJobsBefore: number;
  openJobsAfter: number;
  totalJobsAfter: number;
  durationMs: number;
  timestamp: string;
  message: string;
}

/**
 * Enterprise service managing bulk job lifecycle maintenance, soft deletion, and permanent purges.
 * Enforces transaction safety, cascade telemetry checks, audit logging, and explicit safety guards.
 */
@Injectable()
export class AdminJobMaintenanceService {
  private readonly logger = new Logger(AdminJobMaintenanceService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Pre-execution impact analysis detailing the number of jobs and cascading associations
   * that will be affected by a bulk deletion action.
   */
  async getPreview(): Promise<JobMaintenancePreview> {
    const [totalJobs, openJobs, associatedCategories, associatedNotifications, companiesWithJobs] =
      await Promise.all([
        this.prisma.job.count(),
        this.prisma.job.count({ where: { status: 'OPEN' } }),
        this.prisma.jobCategory.count(),
        this.prisma.notification.count(),
        this.prisma.company.count({ where: { jobs: { some: {} } } }),
      ]);

    return {
      totalJobs,
      openJobs,
      closedJobs: Math.max(0, totalJobs - openJobs),
      associatedCategories,
      associatedNotifications,
      companiesWithJobs,
    };
  }

  /**
   * Executes a verified bulk job lifecycle operation (Soft Delete, Hard Delete, or Reopen/Restore).
   */
  async bulkDelete(dto: BulkDeleteJobsDto): Promise<BulkJobOperationResult> {
    switch (dto.mode) {
      case 'soft':
        return this.executeSoftDelete(dto.confirmation);
      case 'hard':
        return this.executeHardDelete(dto.confirmation);
      case 'restore':
        return this.executeRestore(dto.confirmation);
      default:
        throw new BadRequestException(
          `Unsupported operation mode: ${(dto as BulkDeleteJobsDto).mode}`,
        );
    }
  }

  /**
   * Soft Delete: transitions all active OPEN jobs to CLOSED status.
   * Preserves historical vacancy records, hashes, applicant notifications, and company associations.
   * When fresh crawler runs, currently active career page postings are automatically re-opened.
   */
  private async executeSoftDelete(confirmation: string): Promise<BulkJobOperationResult> {
    if (confirmation !== 'CONFIRM_SOFT_DELETE') {
      throw new BadRequestException(
        'Safety verification failed: Confirmation token must match "CONFIRM_SOFT_DELETE".',
      );
    }

    const startTime = Date.now();
    const [openBefore, totalBefore] = await Promise.all([
      this.prisma.job.count({ where: { status: 'OPEN' } }),
      this.prisma.job.count(),
    ]);

    const updateResult = await this.prisma.job.updateMany({
      where: { status: 'OPEN' },
      data: { status: 'CLOSED' },
    });

    const durationMs = Date.now() - startTime;
    this.logger.warn(
      `[ENTERPRISE AUDIT] Admin initiated bulk SOFT DELETE: ${updateResult.count} OPEN jobs transitioned to CLOSED status in ${durationMs}ms. (Total database jobs: ${totalBefore})`,
    );

    return {
      success: true,
      mode: 'soft',
      affectedCount: updateResult.count,
      openJobsBefore: openBefore,
      totalJobsBefore: totalBefore,
      openJobsAfter: 0,
      totalJobsAfter: totalBefore,
      durationMs,
      timestamp: new Date().toISOString(),
      message: `Successfully soft-deleted ${updateResult.count} active job(s). All postings are now marked as CLOSED. A fresh crawl will re-verify and reopen active postings.`,
    };
  }

  /**
   * Hard Delete: permanently deletes all job records from the database.
   * Cascading foreign key constraints automatically clean up job_categories and notification logs.
   * Prepares the system for a fresh crawl where every discovered vacancy is ingested from scratch.
   */
  private async executeHardDelete(confirmation: string): Promise<BulkJobOperationResult> {
    if (confirmation !== 'CONFIRM_HARD_DELETE') {
      throw new BadRequestException(
        'Safety verification failed: Confirmation token must match "CONFIRM_HARD_DELETE".',
      );
    }

    const startTime = Date.now();
    const [openBefore, totalBefore] = await Promise.all([
      this.prisma.job.count({ where: { status: 'OPEN' } }),
      this.prisma.job.count(),
    ]);

    const deleteResult = await this.prisma.$transaction(
      async (tx) => {
        return tx.job.deleteMany({});
      },
      { timeout: 60000 },
    );

    const durationMs = Date.now() - startTime;
    this.logger.error(
      `[ENTERPRISE AUDIT CRITICAL] Admin executed HARD PURGE: ${deleteResult.count} jobs permanently deleted in ${durationMs}ms. Database jobs reset to 0.`,
    );

    return {
      success: true,
      mode: 'hard',
      affectedCount: deleteResult.count,
      openJobsBefore: openBefore,
      totalJobsBefore: totalBefore,
      openJobsAfter: 0,
      totalJobsAfter: 0,
      durationMs,
      timestamp: new Date().toISOString(),
      message: `Successfully purged ${deleteResult.count} job(s) from database. Postings and per-job relations have been removed while master categories and company categories remain preserved. Database is ready for a fresh crawl from scratch.`,
    };
  }

  /**
   * Reopen / Restore: transitions all CLOSED jobs back to OPEN status.
   * Allows administrators to quickly revert accidental soft deletions before crawler executions.
   */
  private async executeRestore(confirmation: string): Promise<BulkJobOperationResult> {
    if (confirmation !== 'CONFIRM_RESTORE') {
      throw new BadRequestException(
        'Safety verification failed: Confirmation token must match "CONFIRM_RESTORE".',
      );
    }

    const startTime = Date.now();
    const [closedBefore, totalBefore] = await Promise.all([
      this.prisma.job.count({ where: { status: 'CLOSED' } }),
      this.prisma.job.count(),
    ]);

    const updateResult = await this.prisma.job.updateMany({
      where: { status: 'CLOSED' },
      data: { status: 'OPEN' },
    });

    const durationMs = Date.now() - startTime;
    this.logger.log(
      `[ENTERPRISE AUDIT] Admin executed RESTORE: ${updateResult.count} CLOSED jobs transitioned back to OPEN status in ${durationMs}ms.`,
    );

    return {
      success: true,
      mode: 'restore',
      affectedCount: updateResult.count,
      openJobsBefore: Math.max(0, totalBefore - closedBefore),
      totalJobsBefore: totalBefore,
      openJobsAfter: updateResult.count,
      totalJobsAfter: totalBefore,
      durationMs,
      timestamp: new Date().toISOString(),
      message: `Successfully restored ${updateResult.count} job(s) to OPEN status.`,
    };
  }
}
