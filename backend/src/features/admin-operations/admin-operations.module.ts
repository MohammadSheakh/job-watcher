import { Module } from '@nestjs/common';
import { AuthenticationModule } from '../authentication/authentication.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AdminCandidatesController } from './controllers/admin-candidates.controller.js';
import { AdminCandidatesService } from './services/admin-candidates.service.js';
import { AdminDashboardController } from './controllers/admin-dashboard.controller.js';
import { AdminDashboardService } from './services/admin-dashboard.service.js';
import { AdminAnalyticsController } from './controllers/admin-analytics.controller.js';
import { AdminAnalyticsService } from './services/admin-analytics.service.js';
import { AdminTaxonomyAnalyticsService } from './services/admin-taxonomy-analytics.service.js';
import { AdminCrawlerAnalyticsService } from './services/admin-crawler-analytics.service.js';
import { AdminDemandAnalyticsService } from './services/admin-demand-analytics.service.js';

@Module({
  imports: [AuthenticationModule, SettingsModule, NotificationsModule],
  controllers: [AdminCandidatesController, AdminDashboardController, AdminAnalyticsController],
  providers: [
    AdminCandidatesService,
    AdminDashboardService,
    AdminAnalyticsService,
    AdminTaxonomyAnalyticsService,
    AdminCrawlerAnalyticsService,
    AdminDemandAnalyticsService,
  ],
  exports: [
    AdminCandidatesService,
    AdminDashboardService,
    AdminAnalyticsService,
    AdminTaxonomyAnalyticsService,
    AdminCrawlerAnalyticsService,
    AdminDemandAnalyticsService,
  ],
})
export class AdminOperationsModule {}
