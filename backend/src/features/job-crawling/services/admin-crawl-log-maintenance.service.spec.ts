/* eslint-disable @typescript-eslint/no-explicit-any */
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { AdminCrawlLogMaintenanceService } from './admin-crawl-log-maintenance.service.js';
import { PrismaService } from '@app/database';

describe('AdminCrawlLogMaintenanceService', () => {
  let service: AdminCrawlLogMaintenanceService;
  let mockPrisma: any;

  beforeEach(async () => {
    mockPrisma = {
      crawlLog: {
        count: jest.fn(),
        deleteMany: jest.fn(),
      },
      company: {
        count: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => {
        return cb(mockPrisma);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminCrawlLogMaintenanceService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AdminCrawlLogMaintenanceService>(AdminCrawlLogMaintenanceService);
  });

  describe('getPreview', () => {
    it('aggregates total, linked, unlinked, success, failure, and company counts', async () => {
      mockPrisma.crawlLog.count
        .mockResolvedValueOnce(420) // totalLogs
        .mockResolvedValueOnce(400) // linkedLogs
        .mockResolvedValueOnce(310) // successLogs
        .mockResolvedValueOnce(110); // failureLogs
      mockPrisma.company.count.mockResolvedValueOnce(64);

      const preview = await service.getPreview();

      expect(preview).toEqual({
        totalLogs: 420,
        linkedLogs: 400,
        unlinkedLogs: 20,
        successLogs: 310,
        failureLogs: 110,
        companiesWithLogs: 64,
      });
    });

    it('clamps unlinkedLogs to zero when counts are equal', async () => {
      mockPrisma.crawlLog.count
        .mockResolvedValueOnce(50)
        .mockResolvedValueOnce(50)
        .mockResolvedValueOnce(50)
        .mockResolvedValueOnce(0);
      mockPrisma.company.count.mockResolvedValueOnce(10);

      const preview = await service.getPreview();

      expect(preview.unlinkedLogs).toBe(0);
    });
  });

  describe('hardDeleteAll', () => {
    it('rejects execution when confirmation token is invalid', async () => {
      await expect(
        service.hardDeleteAll({
          confirmation: 'WRONG_TOKEN',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(mockPrisma.crawlLog.deleteMany).not.toHaveBeenCalled();
    });

    it('permanently deletes all crawl logs inside transaction when confirmation is valid', async () => {
      mockPrisma.crawlLog.count
        .mockResolvedValueOnce(420) // total before
        .mockResolvedValueOnce(400); // linked before
      mockPrisma.crawlLog.deleteMany.mockResolvedValueOnce({ count: 420 });

      const result = await service.hardDeleteAll({
        confirmation: 'CONFIRM_HARD_DELETE',
      });

      expect(result.success).toBe(true);
      expect(result.affectedCount).toBe(420);
      expect(result.totalLogsBefore).toBe(420);
      expect(result.linkedLogsBefore).toBe(400);
      expect(result.totalLogsAfter).toBe(0);
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockPrisma.crawlLog.deleteMany).toHaveBeenCalledWith({});
    });
  });
});
