import 'reflect-metadata';
import { Global, Module, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '@app/database';
import { AppConfigService } from '../../src/config/config.service';
import { AuthenticationModule } from '../../src/features/authentication/authentication.module';
import { AdminOperationsModule } from '../../src/features/admin-operations/admin-operations.module';
import { SettingsModule } from '../../src/features/settings/settings.module';
import { AdminAnalyticsService } from '../../src/features/admin-operations/services/admin-analytics.service';
import { AdminTaxonomyAnalyticsService } from '../../src/features/admin-operations/services/admin-taxonomy-analytics.service';
import { AdminCrawlerAnalyticsService } from '../../src/features/admin-operations/services/admin-crawler-analytics.service';
import { AdminDemandAnalyticsService } from '../../src/features/admin-operations/services/admin-demand-analytics.service';

const prisma = {
  $queryRaw: jest.fn(),
  company: { count: jest.fn() },
  job: { count: jest.fn() },
  candidate: { count: jest.fn() },
  notification: { count: jest.fn() },
  crawlLog: { count: jest.fn(), findMany: jest.fn() },
  setting: { findMany: jest.fn() },
  $transaction: jest.fn(),
};

@Global()
@Module({
  providers: [
    { provide: PrismaService, useValue: prisma },
    {
      provide: AppConfigService,
      useValue: { app: { adminUsername: 'test-admin', adminPassword: 'test-admin-password' } },
    },
  ],
  exports: [PrismaService, AppConfigService],
})
class TestInfrastructureModule {}

describe('Admin Analytics Service and HTTP Controller', () => {
  let app: INestApplication;
  let analyticsService: AdminAnalyticsService;
  let taxonomyService: AdminTaxonomyAnalyticsService;
  let crawlerService: AdminCrawlerAnalyticsService;
  let demandService: AdminDemandAnalyticsService;

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [
        TestInfrastructureModule,
        AuthenticationModule,
        SettingsModule,
        AdminOperationsModule,
      ],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    analyticsService = app.get(AdminAnalyticsService);
    taxonomyService = app.get(AdminTaxonomyAnalyticsService);
    crawlerService = app.get(AdminCrawlerAnalyticsService);
    demandService = app.get(AdminDemandAnalyticsService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  function mockOverviewQueries() {
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          total_companies: 200,
          approved_companies: 180,
          pending_companies: 15,
          rejected_companies: 5,
          active_companies: 170,
          monitor_ready_companies: 100,
          monitor_ready_healthy: 85,
          monitor_ready_quarantined: 15,
          monitor_ready_with_open_jobs: 32,
          never_crawled_monitor_ready: 10,
          companies_other_only_or_uncategorized: 40,
          total_jobs: 500,
          open_jobs: 200,
          closed_jobs: 300,
          stale_open_jobs_7d: 30,
          stale_open_jobs_14d: 12,
          expired_deadline_open_jobs: 8,
          missing_deadline_open_jobs: 140,
          missing_application_url_open_jobs: 5,
          open_jobs_with_direct_category: 120,
          open_jobs_company_inherited_only: 60,
          open_jobs_uncategorized: 20,
          window_crawl_runs: 400,
          window_crawl_success: 320,
          window_crawl_failures: 80,
          window_unique_companies_crawled: 90,
          window_zero_job_success_runs: 110,
        },
      ])
      .mockResolvedValueOnce([
        {
          action: 'MONITOR_READY',
          total_companies: 100,
          active_companies: 100,
          approved_companies: 100,
          pending_companies: 0,
          crawl_failed_companies: 15,
          needs_manual_review: 2,
          needs_enrichment: 0,
          never_crawled: 10,
          companies_with_open_jobs: 32,
          open_jobs: 190,
          closed_jobs: 280,
        },
        {
          action: 'MANUAL_REVIEW',
          total_companies: 50,
          active_companies: 40,
          approved_companies: 45,
          pending_companies: 5,
          crawl_failed_companies: 0,
          needs_manual_review: 50,
          needs_enrichment: 10,
          never_crawled: 40,
          companies_with_open_jobs: 2,
          open_jobs: 10,
          closed_jobs: 20,
        },
      ])
      .mockResolvedValueOnce([
        {
          total_companies: 200,
          has_website_url: 190,
          has_career_url: 110,
          has_linkedin_url: 140,
          has_email: 60,
          has_location: 160,
          has_tech_stack: 90,
          has_meaningful_category: 160,
          ever_crawled: 120,
          pending_approval: 15,
          needs_manual_review: 52,
          needs_enrichment: 30,
          crawl_failed: 15,
        },
      ])
      .mockResolvedValueOnce([
        {
          company_id: 'c_alpha',
          company_name: 'Alpha Tech',
          recommended_action: 'MONITOR_READY',
          crawl_failed: false,
          open_jobs: 80,
          closed_jobs: 20,
          last_checked_at: new Date('2026-11-11T10:00:00Z'),
        },
        {
          company_id: 'c_beta',
          company_name: 'Beta Systems',
          recommended_action: 'MONITOR_READY',
          crawl_failed: true,
          open_jobs: 40,
          closed_jobs: 10,
          last_checked_at: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          open_with_skills: 150,
          open_with_experience: 110,
          open_with_location: 180,
          open_with_deadline: 60,
          open_with_application_url: 195,
          open_with_work_mode: 130,
        },
      ])
      .mockResolvedValueOnce([
        { work_mode: 'Onsite', open_jobs: 90, closed_jobs: 120, total_jobs: 210 },
        { work_mode: 'Unspecified', open_jobs: 70, closed_jobs: 150, total_jobs: 220 },
        { work_mode: 'Remote', open_jobs: 40, closed_jobs: 30, total_jobs: 70 },
      ]);
  }

  describe('AdminAnalyticsService unit tests', () => {
    it('computes overview metrics, Pareto concentration, and hygiene rates accurately', async () => {
      mockOverviewQueries();

      const result = await analyticsService.getOverview({ windowDays: 30 });

      expect(result.windowDays).toBe(30);
      expect(result.summary.monitorReadyCompanies).toBe(100);
      expect(result.summary.monitorReadyWithOpenJobs).toBe(32);
      expect(result.summary.openJobsUncategorized).toBe(20);
      expect(result.hiringConcentration.companiesWithOpenJobs).toBe(34);
      expect(result.hiringConcentration.zeroOpenJobMonitorReadyCount).toBe(68);
      expect(result.hiringConcentration.top5SharePct).toBe(60);
      expect(result.hiringConcentration.topCompanies[0]?.cumulativeSharePct).toBe(40);
      expect(result.hiringConcentration.topCompanies[1]?.cumulativeSharePct).toBe(60);
      expect(result.companyHygiene[0]?.ratePct).toBe(95);
    });

    it('handles empty database rows safely without division by zero', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const result = await analyticsService.getOverview({ windowDays: 0 });
      expect(result.summary.totalCompanies).toBe(0);
      expect(result.summary.openJobs).toBe(0);
      expect(result.hiringConcentration.top10SharePct).toBe(0);
      expect(result.companyHygiene.every((row) => row.ratePct === 0)).toBe(true);
    });
  });

  describe('AdminAnalyticsController HTTP integration', () => {
    it('rejects unauthenticated requests with HTTP 401', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/analytics/overview').expect(401);
    });

    it('rejects invalid windowDays or unknown query params with HTTP 400', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/overview?windowDays=15')
        .auth('test-admin', 'test-admin-password')
        .expect(400);

      await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/overview?extra=1')
        .auth('test-admin', 'test-admin-password')
        .expect(400);
    });

    it('returns analytics overview with Cache-Control: no-store when authenticated', async () => {
      mockOverviewQueries();

      const res = await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/overview?windowDays=7')
        .auth('test-admin', 'test-admin-password')
        .expect(200);

      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.windowDays).toBe(7);
      expect(res.body.summary.totalCompanies).toBe(200);
      expect(res.body.actionPipeline).toHaveLength(2);
      expect(res.body.jobReadiness.workModes).toHaveLength(3);
    });
  });

  function mockTaxonomyQueries() {
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          total_jobs: 200,
          direct_only_jobs: 50,
          both_verified_jobs: 70,
          company_inherited_only_jobs: 60,
          uncategorized_jobs: 20,
        },
      ])
      .mockResolvedValueOnce([
        {
          dimension: 'technology',
          total_jobs: 200,
          direct_only_jobs: 40,
          both_verified_jobs: 60,
          company_inherited_only_jobs: 50,
          uncovered_jobs: 50,
        },
        {
          dimension: 'domain',
          total_jobs: 200,
          direct_only_jobs: 30,
          both_verified_jobs: 50,
          company_inherited_only_jobs: 80,
          uncovered_jobs: 40,
        },
        {
          dimension: 'sector',
          total_jobs: 200,
          direct_only_jobs: 0,
          both_verified_jobs: 0,
          company_inherited_only_jobs: 90,
          uncovered_jobs: 110,
        },
      ])
      .mockResolvedValueOnce([
        {
          category_id: '1',
          name: 'React',
          type: 'technology',
          total_companies: 25,
          monitor_ready_companies: 18,
          companies_with_jobs: 12,
          scope_all_jobs: 85,
          scope_job_only_jobs: 55,
          scope_company_only_jobs: 60,
          direct_only_jobs: 25,
          both_verified_jobs: 30,
          company_inherited_only_jobs: 30,
          title_tagged_jobs: 35,
          skills_tagged_jobs: 12,
          description_tagged_jobs: 8,
        },
        {
          category_id: '2',
          name: 'Bank/Fintech',
          type: 'sector',
          total_companies: 15,
          monitor_ready_companies: 10,
          companies_with_jobs: 5,
          scope_all_jobs: 40,
          scope_job_only_jobs: 0,
          scope_company_only_jobs: 40,
          direct_only_jobs: 0,
          both_verified_jobs: 0,
          company_inherited_only_jobs: 40,
          title_tagged_jobs: 0,
          skills_tagged_jobs: 0,
          description_tagged_jobs: 0,
        },
      ])
      .mockResolvedValueOnce([
        { source: 'title', count: 100 },
        { source: 'skills', count: 40 },
      ])
      .mockResolvedValueOnce([
        { source: 'xlsx_inferred', count: 300 },
        { source: 'manual', count: 50 },
      ])
      .mockResolvedValueOnce([
        { technology: 'React', domain: 'Frontend', direct_count: 35, all_scope_count: 65 },
        { technology: 'React', domain: 'Backend', direct_count: 4, all_scope_count: 20 },
      ]);
  }

  describe('AdminTaxonomyAnalyticsService & HTTP endpoint', () => {
    it('computes 3-way Match Scope attribution across technology, domain, and sector', async () => {
      mockTaxonomyQueries();

      const result = await taxonomyService.getTaxonomy({ jobStatus: 'OPEN' });

      expect(result.jobStatus).toBe('OPEN');
      expect(result.scopeSummary).toEqual({
        totalJobs: 200,
        scopeAllJobs: 180,
        scopeJobOnlyJobs: 120,
        scopeCompanyOnlyJobs: 130,
        directOnlyJobs: 50,
        bothVerifiedJobs: 70,
        companyInheritedOnlyJobs: 60,
        uncategorizedJobs: 20,
      });
      expect(result.dimensionScopes[2]).toMatchObject({
        dimension: 'sector',
        scopeJobOnlyJobs: 0,
        scopeCompanyOnlyJobs: 90,
      });
      expect(result.techDomainMatrix.technologies).toEqual(['React']);
      expect(result.techDomainMatrix.domains).toEqual(['Frontend', 'Backend']);
    });

    it('rejects unauthenticated or invalid jobStatus requests on /taxonomy', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/analytics/taxonomy').expect(401);

      await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/taxonomy?jobStatus=INVALID')
        .auth('test-admin', 'test-admin-password')
        .expect(400);
    });

    it('returns taxonomy analytics with Cache-Control: no-store when authenticated', async () => {
      mockTaxonomyQueries();

      const res = await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/taxonomy?jobStatus=ALL')
        .auth('test-admin', 'test-admin-password')
        .expect(200);

      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.jobStatus).toBe('ALL');
      expect(res.body.categories).toHaveLength(2);
      expect(res.body.jobSignalSources).toHaveLength(2);
    });
  });

  function mockCrawlerQueries() {
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          total_runs: 500,
          success_runs: 410,
          failed_runs: 90,
          productive_runs: 260,
          zero_job_success_runs: 150,
          total_jobs_found: 1450,
          total_jobs_created: 180,
          total_jobs_updated: 1200,
          unique_companies_attempted: 110,
          unique_companies_with_jobs: 55,
          avg_duration_ms: 1840,
          p50_duration_ms: 920,
          p90_duration_ms: 4200,
          p99_duration_ms: 11500,
          telemetry_missing_count: 12,
          quarantined_companies: 14,
        },
      ])
      .mockResolvedValueOnce([
        {
          day: '2026-11-10',
          total_runs: 100,
          success_runs: 85,
          failed_runs: 15,
          zero_job_success_runs: 25,
          jobs_found: 310,
          jobs_created: 40,
          jobs_updated: 250,
          avg_duration_ms: 1620,
        },
        {
          day: '2026-11-11',
          total_runs: 120,
          success_runs: 95,
          failed_runs: 25,
          zero_job_success_runs: 30,
          jobs_found: 340,
          jobs_created: 52,
          jobs_updated: 270,
          avg_duration_ms: 1950,
        },
      ])
      .mockResolvedValueOnce([
        {
          crawler_type: 'Generic HTML',
          total_runs: 350,
          success_runs: 280,
          failed_runs: 70,
          zero_job_success_runs: 120,
          jobs_found: 600,
          jobs_created: 80,
          jobs_updated: 500,
          p50_duration_ms: 850,
          p90_duration_ms: 3100,
          p99_duration_ms: 9200,
        },
        {
          crawler_type: 'ATS: GREENHOUSE',
          total_runs: 100,
          success_runs: 98,
          failed_runs: 2,
          zero_job_success_runs: 10,
          jobs_found: 700,
          jobs_created: 85,
          jobs_updated: 590,
          p50_duration_ms: 420,
          p90_duration_ms: 900,
          p99_duration_ms: 1450,
        },
      ])
      .mockResolvedValueOnce([
        { category: 'Bot Challenge / Access Denied (403)', count: 48 },
        { category: 'Request Timeout', count: 22 },
      ])
      .mockResolvedValueOnce([
        { status_label: '200', success_count: 410, failure_count: 0, total_count: 410 },
        { status_label: '403', success_count: 0, failure_count: 48, total_count: 48 },
      ])
      .mockResolvedValueOnce([
        { action_taken: 'MONITOR_READY', count: 410 },
        { action_taken: 'CUSTOM_ADAPTER_REQUIRED', count: 48 },
      ])
      .mockResolvedValueOnce([
        {
          company_id: 'c_blocked',
          company_name: 'Shielded Corp',
          recommended_action: 'MONITOR_READY',
          crawl_failed: true,
          crawl_failure_count: 7,
          window_failures: 5,
          open_jobs: 12,
          last_crawl_failed_at: new Date('2026-11-11T08:00:00Z'),
          last_checked_at: new Date('2026-11-11T08:00:00Z'),
          last_crawl_error: 'HTTP_STATUS: Career page returned HTTP 403.',
        },
      ]);
  }

  describe('AdminCrawlerAnalyticsService & HTTP endpoint', () => {
    it('computes crawler telemetry, latency percentiles, failure taxonomy, and offenders', async () => {
      mockCrawlerQueries();

      const result = await crawlerService.getCrawlerTelemetry({ windowDays: 30 });

      expect(result.windowDays).toBe(30);
      expect(result.summary.p50DurationMs).toBe(920);
      expect(result.summary.p99DurationMs).toBe(11500);
      expect(result.summary.zeroJobSuccessRuns).toBe(150);
      expect(result.dailySeries).toHaveLength(2);
      expect(result.engines[1]?.crawlerType).toBe('ATS: GREENHOUSE');
      expect(result.repeatOffenders[0]?.openJobs).toBe(12);
    });

    it('handles empty crawl_logs safely with null latencies', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const result = await crawlerService.getCrawlerTelemetry({ windowDays: 7 });
      expect(result.summary.totalRuns).toBe(0);
      expect(result.summary.p50DurationMs).toBeNull();
      expect(result.summary.p99DurationMs).toBeNull();
      expect(result.repeatOffenders).toEqual([]);
    });

    it('rejects unauthenticated or invalid windowDays requests on /crawler', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/analytics/crawler').expect(401);

      await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/crawler?windowDays=14')
        .auth('test-admin', 'test-admin-password')
        .expect(400);
    });

    it('returns crawler telemetry with Cache-Control: no-store when authenticated', async () => {
      mockCrawlerQueries();

      const res = await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/crawler?windowDays=30')
        .auth('test-admin', 'test-admin-password')
        .expect(200);

      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.summary.totalRuns).toBe(500);
      expect(res.body.failureTaxonomy).toHaveLength(2);
      expect(res.body.httpStatuses).toHaveLength(2);
    });
  });

  function mockDemandQueries() {
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          total_candidates: 40,
          approved_active_candidates: 30,
          pending_candidates: 6,
          rejected_candidates: 2,
          inactive_candidates: 2,
          must_change_password_count: 5,
          google_linked_count: 14,
          password_configured_count: 26,
          candidates_with_skills: 28,
          candidates_with_preferences: 25,
          candidates_with_notifications: 18,
          avg_minimum_match_score: 72,
          window_notifications: 240,
          all_time_notifications: 620,
          unique_candidates_notified: 18,
          unique_jobs_notified: 95,
          avg_match_score: 81,
          p50_match_score: 80,
          p90_match_score: 94,
          unscored_notifications: 4,
          total_search_runs: 60,
          successful_search_runs: 54,
          failed_search_runs: 6,
          zero_match_search_runs: 15,
        },
      ])
      .mockResolvedValueOnce([
        { bucket: '90-100', count: 40 },
        { bucket: '80-89', count: 96 },
        { bucket: '70-79', count: 100 },
        { bucket: 'Unscored', count: 4 },
      ])
      .mockResolvedValueOnce([
        {
          category_id: '10',
          name: 'AI',
          type: 'domain',
          preferred_by_candidates: 16,
          excluded_by_candidates: 0,
          open_jobs_scope_all: 8,
          open_jobs_direct_only: 3,
          companies_tagged: 12,
        },
        {
          category_id: '11',
          name: 'WordPress',
          type: 'technology',
          preferred_by_candidates: 0,
          excluded_by_candidates: 9,
          open_jobs_scope_all: 34,
          open_jobs_direct_only: 22,
          companies_tagged: 25,
        },
      ])
      .mockResolvedValueOnce([
        { work_mode: 'Remote', candidates_preferring: 22, open_jobs_offering: 18 },
        { work_mode: 'Hybrid', candidates_preferring: 14, open_jobs_offering: 25 },
        { work_mode: 'Onsite', candidates_preferring: 8, open_jobs_offering: 90 },
      ])
      .mockResolvedValueOnce([
        {
          status: 'APPLIED',
          total_entries: 45,
          unique_candidates: 16,
          unique_companies: 24,
          total_reapplies: 3,
        },
        {
          status: 'EXCLUDED',
          total_entries: 22,
          unique_candidates: 11,
          unique_companies: 14,
          total_reapplies: 0,
        },
      ])
      .mockResolvedValueOnce([
        {
          company_id: 'c_agency',
          company_name: 'Agency X',
          planning_count: 1,
          applied_count: 2,
          excluded_count: 7,
        },
      ])
      .mockResolvedValueOnce([
        {
          mode: 'STANDARD',
          total_runs: 45,
          successful_runs: 42,
          zero_match_runs: 12,
          companies_checked: 220,
          jobs_found: 180,
          matches_found: 95,
        },
        {
          mode: 'AI',
          total_runs: 15,
          successful_runs: 12,
          zero_match_runs: 3,
          companies_checked: 75,
          jobs_found: 60,
          matches_found: 40,
        },
      ]);
  }

  describe('AdminDemandAnalyticsService & HTTP endpoint', () => {
    it('computes supply/demand gaps, match score percentiles, work-mode alignment, and quick search', async () => {
      mockDemandQueries();

      const result = await demandService.getDemandAnalytics({ windowDays: 30 });

      expect(result.windowDays).toBe(30);
      expect(result.summary.approvedActiveCandidates).toBe(30);
      expect(result.summary.mustChangePasswordCount).toBe(5);
      expect(result.summary.p50MatchScore).toBe(80);
      expect(result.supplyDemandGaps[0]).toMatchObject({
        name: 'AI',
        preferredByCandidates: 16,
        openJobsDirectOnly: 3,
      });
      expect(result.workModeAlignment[0]?.workMode).toBe('Remote');
      expect(result.companySentiment[0]?.excludedCount).toBe(7);
      expect(result.quickSearchModes).toHaveLength(2);
    });

    it('handles empty candidate/notification tables safely', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const result = await demandService.getDemandAnalytics({ windowDays: 0 });
      expect(result.summary.totalCandidates).toBe(0);
      expect(result.summary.avgMatchScore).toBeNull();
      expect(result.supplyDemandGaps).toEqual([]);
    });

    it('rejects unauthenticated or invalid windowDays requests on /demand', async () => {
      await request(app.getHttpServer()).get('/api/v1/admin/analytics/demand').expect(401);

      await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/demand?windowDays=99')
        .auth('test-admin', 'test-admin-password')
        .expect(400);
    });

    it('returns demand analytics with Cache-Control: no-store when authenticated', async () => {
      mockDemandQueries();

      const res = await request(app.getHttpServer())
        .get('/api/v1/admin/analytics/demand?windowDays=30')
        .auth('test-admin', 'test-admin-password')
        .expect(200);

      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.summary.windowNotifications).toBe(240);
      expect(res.body.matchScoreHistogram).toHaveLength(4);
      expect(res.body.pipelineStates).toHaveLength(2);
    });
  });
});
