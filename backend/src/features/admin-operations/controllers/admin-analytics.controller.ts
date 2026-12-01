import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { RateLimit } from '@app/common';
import { AdminBasicAuthGuard } from '../../authentication/guards/admin-basic-auth.guard.js';
import { AnalyticsOverviewQueryDto } from '../dto/analytics-overview-query.dto.js';
import { AnalyticsTaxonomyQueryDto } from '../dto/analytics-taxonomy-query.dto.js';
import {
  AdminAnalyticsService,
  type AdminAnalyticsOverview,
} from '../services/admin-analytics.service.js';
import {
  AdminTaxonomyAnalyticsService,
  type AdminTaxonomyAnalytics,
} from '../services/admin-taxonomy-analytics.service.js';
import {
  AdminCrawlerAnalyticsService,
  type AdminCrawlerAnalytics,
} from '../services/admin-crawler-analytics.service.js';
import {
  AdminDemandAnalyticsService,
  type AdminDemandAnalytics,
} from '../services/admin-demand-analytics.service.js';

/** Basic-authenticated enterprise analytics endpoint for operational & data-quality intelligence. */
@Controller('admin/analytics')
@UseGuards(AdminBasicAuthGuard)
export class AdminAnalyticsController {
  constructor(
    private readonly analytics: AdminAnalyticsService,
    private readonly taxonomyAnalytics: AdminTaxonomyAnalyticsService,
    private readonly crawlerAnalytics: AdminCrawlerAnalyticsService,
    private readonly demandAnalytics: AdminDemandAnalyticsService,
  ) {}

  /** Return brutally honest executive, company pipeline, action, concentration, and job-quality metrics. */
  @Get('overview')
  @Header('Cache-Control', 'no-store')
  @RateLimit({ windowMs: 60_000, max: 60, keyPrefix: 'admin_analytics_overview' })
  getOverview(
    @Query()
    query: AnalyticsOverviewQueryDto,
  ): Promise<AdminAnalyticsOverview> {
    return this.analytics.getOverview(query);
  }

  /** Return technology, domain, sector, and Match Scope attribution analytics. */
  @Get('taxonomy')
  @Header('Cache-Control', 'no-store')
  @RateLimit({ windowMs: 60_000, max: 60, keyPrefix: 'admin_analytics_taxonomy' })
  getTaxonomy(
    @Query()
    query: AnalyticsTaxonomyQueryDto,
  ): Promise<AdminTaxonomyAnalytics> {
    return this.taxonomyAnalytics.getTaxonomy(query);
  }

  /** Return crawler daily time-series, latency percentiles, failure taxonomy, and quarantined companies. */
  @Get('crawler')
  @Header('Cache-Control', 'no-store')
  @RateLimit({ windowMs: 60_000, max: 60, keyPrefix: 'admin_analytics_crawler' })
  getCrawler(
    @Query()
    query: AnalyticsOverviewQueryDto,
  ): Promise<AdminCrawlerAnalytics> {
    return this.crawlerAnalytics.getCrawlerTelemetry(query);
  }

  /** Return candidate supply/demand gaps, match-score quality, quick-search funnel, and pipeline sentiment. */
  @Get('demand')
  @Header('Cache-Control', 'no-store')
  @RateLimit({ windowMs: 60_000, max: 60, keyPrefix: 'admin_analytics_demand' })
  getDemand(
    @Query()
    query: AnalyticsOverviewQueryDto,
  ): Promise<AdminDemandAnalytics> {
    return this.demandAnalytics.getDemandAnalytics(query);
  }
}
