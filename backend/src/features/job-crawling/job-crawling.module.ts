import { CrawlExecutionModule } from './crawl-execution.module.js';
import { Module } from '@nestjs/common';
import { AuthenticationModule } from '../authentication/authentication.module.js';
import { AdminJobsController } from './controllers/admin-jobs.controller.js';
import { AdminCrawlLogsController } from './controllers/admin-crawl-logs.controller.js';
import { AdminJobCatalogService } from './services/admin-job-catalog.service.js';
import { AdminCrawlLogService } from './services/admin-crawl-log.service.js';
import { AdminCrawlLogMaintenanceService } from './services/admin-crawl-log-maintenance.service.js';
import { AdminJobMaintenanceService } from './services/admin-job-maintenance.service.js';

@Module({
  imports: [AuthenticationModule, CrawlExecutionModule],
  controllers: [AdminJobsController, AdminCrawlLogsController],
  providers: [
    AdminJobCatalogService,
    AdminCrawlLogService,
    AdminCrawlLogMaintenanceService,
    AdminJobMaintenanceService,
  ],
  exports: [CrawlExecutionModule, AdminJobMaintenanceService, AdminCrawlLogMaintenanceService],
})
export class JobCrawlingModule {}
