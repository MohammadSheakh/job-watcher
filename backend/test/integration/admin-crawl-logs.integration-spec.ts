import 'reflect-metadata';
import { Global, Module, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '@app/database';
import { AppConfigService } from '../../src/config/config.service';
import { AuthenticationModule } from '../../src/features/authentication/authentication.module';
import { AdminCrawlLogsController } from '../../src/features/job-crawling/controllers/admin-crawl-logs.controller';
import { AdminCrawlLogService } from '../../src/features/job-crawling/services/admin-crawl-log.service';
import { AdminCrawlLogMaintenanceService } from '../../src/features/job-crawling/services/admin-crawl-log-maintenance.service';

const prisma = {
  crawlLog: {
    count: jest.fn(),
    findMany: jest.fn(),
    deleteMany: jest.fn(),
  },
  company: {
    count: jest.fn(),
  },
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

describe('Admin Crawl Logs HTTP Controller & Maintenance Integration', () => {
  let app: INestApplication;
  const authHeader = `Basic ${Buffer.from('test-admin:test-admin-password').toString('base64')}`;

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [TestInfrastructureModule, AuthenticationModule],
      controllers: [AdminCrawlLogsController],
      providers: [AdminCrawlLogService, AdminCrawlLogMaintenanceService],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(async (work: unknown) => {
      if (typeof work === 'function') {
        return (work as (tx: typeof prisma) => unknown)(prisma);
      }
      return Promise.all(work as Promise<unknown>[]);
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('rejects unauthenticated requests to preview and purge endpoints with 401', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/crawl-logs/maintenance/preview')
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/admin/crawl-logs/purge')
      .send({ confirmation: 'CONFIRM_HARD_DELETE' })
      .expect(401);
  });

  it('returns live crawl-log maintenance preview metrics with valid Basic Auth', async () => {
    prisma.crawlLog.count
      .mockResolvedValueOnce(120)
      .mockResolvedValueOnce(115)
      .mockResolvedValueOnce(90)
      .mockResolvedValueOnce(30);
    prisma.company.count.mockResolvedValueOnce(42);

    const response = await request(app.getHttpServer())
      .get('/api/v1/admin/crawl-logs/maintenance/preview')
      .set('Authorization', authHeader)
      .expect(200);

    expect(response.body).toEqual({
      totalLogs: 120,
      linkedLogs: 115,
      unlinkedLogs: 5,
      successLogs: 90,
      failureLogs: 30,
      companiesWithLogs: 42,
    });
  });

  it('rejects purge payloads with missing confirmation, invalid token, or non-whitelisted fields', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/crawl-logs/purge')
      .set('Authorization', authHeader)
      .send({})
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/admin/crawl-logs/purge')
      .set('Authorization', authHeader)
      .send({ confirmation: 'CONFIRM_HARD_DELETE', rogue: true })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/admin/crawl-logs/purge')
      .set('Authorization', authHeader)
      .send({ confirmation: 'WRONG_TOKEN' })
      .expect(400);

    expect(prisma.crawlLog.deleteMany).not.toHaveBeenCalled();
  });

  it('executes transactional hard delete of all crawl logs with valid confirmation token', async () => {
    prisma.crawlLog.count.mockResolvedValueOnce(120).mockResolvedValueOnce(115);
    prisma.crawlLog.deleteMany.mockResolvedValueOnce({ count: 120 });

    const response = await request(app.getHttpServer())
      .post('/api/v1/admin/crawl-logs/purge')
      .set('Authorization', authHeader)
      .send({ confirmation: 'CONFIRM_HARD_DELETE' })
      .expect(200);

    expect(response.body).toMatchObject({
      success: true,
      affectedCount: 120,
      totalLogsBefore: 120,
      linkedLogsBefore: 115,
      totalLogsAfter: 0,
    });
    expect(prisma.crawlLog.deleteMany).toHaveBeenCalledWith({});
  });
});
