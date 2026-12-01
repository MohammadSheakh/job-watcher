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
import { RateLimit } from '@app/common';
import { AdminBasicAuthGuard } from '../../authentication/guards/admin-basic-auth.guard.js';
import { CrawlLogListQueryDto } from '../dto/crawl-log-list-query.dto.js';
import { PurgeCrawlLogsDto } from '../dto/purge-crawl-logs.dto.js';
import { AdminCrawlLogMaintenanceService } from '../services/admin-crawl-log-maintenance.service.js';
import { AdminCrawlLogService } from '../services/admin-crawl-log.service.js';

/** Basic-authenticated crawl history and maintenance operations for operational monitoring. */
@Controller('admin/crawl-logs')
@UseGuards(AdminBasicAuthGuard)
export class AdminCrawlLogsController {
  constructor(
    private readonly logs: AdminCrawlLogService,
    private readonly maintenance: AdminCrawlLogMaintenanceService,
  ) {}

  /** Return a bounded page of linked-company crawl results. */
  @Get()
  list(
    @Query()
    query: CrawlLogListQueryDto,
  ) {
    return this.logs.list(query);
  }

  /** Return live crawl-log counts and breakdown before executing a permanent purge. */
  @Get('maintenance/preview')
  @RateLimit({ windowMs: 60_000, max: 60, keyPrefix: 'admin_crawl_log_maintenance_preview' })
  preview() {
    return this.maintenance.getPreview();
  }

  /** Permanently hard-delete all crawl logs after verifying the explicit confirmation token. */
  @Post('purge')
  @HttpCode(HttpStatus.OK)
  @RateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'admin_crawl_log_purge' })
  purge(
    @Body()
    dto: PurgeCrawlLogsDto,
  ) {
    return this.maintenance.hardDeleteAll(dto);
  }
}
