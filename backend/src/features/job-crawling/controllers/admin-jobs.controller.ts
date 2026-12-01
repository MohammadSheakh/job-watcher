import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminBasicAuthGuard } from '../../authentication/guards/admin-basic-auth.guard.js';
import { RateLimit } from '@app/common';
import { JobListQueryDto } from '../dto/job-list-query.dto.js';
import { BulkDeleteJobsDto } from '../dto/bulk-delete-jobs.dto.js';
import { AdminJobCatalogService } from '../services/admin-job-catalog.service.js';
import { AdminJobMaintenanceService } from '../services/admin-job-maintenance.service.js';

/** Basic-authenticated jobs catalog and enterprise maintenance controller. */
@Controller('admin/jobs')
@UseGuards(AdminBasicAuthGuard)
export class AdminJobsController {
  constructor(
    private readonly jobs: AdminJobCatalogService,
    private readonly maintenance: AdminJobMaintenanceService,
  ) {}

  /** Return a bounded, filtered page of discovered jobs. */
  @Get()
  list(
    @Query()
    query: JobListQueryDto,
  ) {
    return this.jobs.list(query);
  }

  /** Return pre-execution breakdown of jobs and linked associations for lifecycle operations. */
  @Get('maintenance/preview')
  @RateLimit({ windowMs: 60_000, max: 60, keyPrefix: 'admin_job_maintenance_preview' })
  preview() {
    return this.maintenance.getPreview();
  }

  /**
   * Execute verified bulk job soft delete, hard delete, or restoration.
   * Requires strict confirmation phrase.
   */
  @Post('bulk-delete')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'admin_job_bulk_delete' })
  bulkDelete(
    @Body()
    dto: BulkDeleteJobsDto,
  ) {
    return this.maintenance.bulkDelete(dto);
  }
}
