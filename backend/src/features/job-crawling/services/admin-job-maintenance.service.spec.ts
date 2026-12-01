/* eslint-disable @typescript-eslint/no-explicit-any */
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { AdminJobMaintenanceService } from './admin-job-maintenance.service.js';
import { PrismaService } from '@app/database';

describe('AdminJobMaintenanceService', () => {
  let service: AdminJobMaintenanceService;
  let mockPrisma: any;

  beforeEach(async () => {
    mockPrisma = {
      job: {
        count: jest.fn(),
        updateMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      jobCategory: {
        count: jest.fn(),
        deleteMany: jest.fn(),
      },
      category: {
        deleteMany: jest.fn(),
        delete: jest.fn(),
      },
      companyCategory: {
        deleteMany: jest.fn(),
        delete: jest.fn(),
      },
      notification: {
        count: jest.fn(),
      },
      company: {
        count: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => {
        return cb(mockPrisma);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [AdminJobMaintenanceService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    service = module.get<AdminJobMaintenanceService>(AdminJobMaintenanceService);
  });

  describe('getPreview', () => {
    it('aggregates live database statistics and cascading counts', async () => {
      mockPrisma.job.count
        .mockResolvedValueOnce(1863) // total
        .mockResolvedValueOnce(1800); // open
      mockPrisma.jobCategory.count.mockResolvedValueOnce(3500);
      mockPrisma.notification.count.mockResolvedValueOnce(120);
      mockPrisma.company.count.mockResolvedValueOnce(45);

      const preview = await service.getPreview();

      expect(preview).toEqual({
        totalJobs: 1863,
        openJobs: 1800,
        closedJobs: 63,
        associatedCategories: 3500,
        associatedNotifications: 120,
        companiesWithJobs: 45,
      });
    });
  });

  describe('bulkDelete - soft mode', () => {
    it('rejects execution if confirmation token is invalid', async () => {
      await expect(
        service.bulkDelete({
          mode: 'soft',
          confirmation: 'WRONG_TOKEN',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('transitions OPEN jobs to CLOSED status with valid confirmation', async () => {
      mockPrisma.job.count
        .mockResolvedValueOnce(1800) // open before
        .mockResolvedValueOnce(1863); // total before
      mockPrisma.job.updateMany.mockResolvedValueOnce({ count: 1800 });

      const result = await service.bulkDelete({
        mode: 'soft',
        confirmation: 'CONFIRM_SOFT_DELETE',
      });

      expect(result.success).toBe(true);
      expect(result.mode).toBe('soft');
      expect(result.affectedCount).toBe(1800);
      expect(result.openJobsBefore).toBe(1800);
      expect(result.totalJobsBefore).toBe(1863);
      expect(result.openJobsAfter).toBe(0);
      expect(result.totalJobsAfter).toBe(1863);
      expect(mockPrisma.job.updateMany).toHaveBeenCalledWith({
        where: { status: 'OPEN' },
        data: { status: 'CLOSED' },
      });
      expect(mockPrisma.jobCategory.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.category.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.category.delete).not.toHaveBeenCalled();
      expect(mockPrisma.companyCategory.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.companyCategory.delete).not.toHaveBeenCalled();
    });
  });

  describe('bulkDelete - hard mode', () => {
    it('rejects execution if confirmation token is invalid', async () => {
      await expect(
        service.bulkDelete({
          mode: 'hard',
          confirmation: 'WRONG_TOKEN',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('permanently deletes all jobs inside transaction with valid confirmation', async () => {
      mockPrisma.job.count
        .mockResolvedValueOnce(1800) // open before
        .mockResolvedValueOnce(1863); // total before
      mockPrisma.job.deleteMany.mockResolvedValueOnce({ count: 1863 });

      const result = await service.bulkDelete({
        mode: 'hard',
        confirmation: 'CONFIRM_HARD_DELETE',
      });

      expect(result.success).toBe(true);
      expect(result.mode).toBe('hard');
      expect(result.affectedCount).toBe(1863);
      expect(result.openJobsBefore).toBe(1800);
      expect(result.totalJobsBefore).toBe(1863);
      expect(result.openJobsAfter).toBe(0);
      expect(result.totalJobsAfter).toBe(0);
      expect(mockPrisma.job.deleteMany).toHaveBeenCalledWith({});
      expect(mockPrisma.category.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.category.delete).not.toHaveBeenCalled();
      expect(mockPrisma.companyCategory.deleteMany).not.toHaveBeenCalled();
      expect(mockPrisma.companyCategory.delete).not.toHaveBeenCalled();
    });
  });

  describe('bulkDelete - restore mode', () => {
    it('restores CLOSED jobs back to OPEN status with valid confirmation', async () => {
      mockPrisma.job.count
        .mockResolvedValueOnce(1800) // closed before
        .mockResolvedValueOnce(1863); // total before
      mockPrisma.job.updateMany.mockResolvedValueOnce({ count: 1800 });

      const result = await service.bulkDelete({
        mode: 'restore',
        confirmation: 'CONFIRM_RESTORE',
      });

      expect(result.success).toBe(true);
      expect(result.mode).toBe('restore');
      expect(result.affectedCount).toBe(1800);
      expect(result.openJobsAfter).toBe(1800);
      expect(mockPrisma.job.updateMany).toHaveBeenCalledWith({
        where: { status: 'CLOSED' },
        data: { status: 'OPEN' },
      });
    });
  });
});
