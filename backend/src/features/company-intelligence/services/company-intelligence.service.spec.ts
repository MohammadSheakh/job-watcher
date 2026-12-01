/* eslint-disable @typescript-eslint/no-explicit-any */
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { CompanyIntelligenceService } from './company-intelligence.service.js';
import { PrismaService } from '@app/database';
import { CareerPageFetcherService } from '../../job-crawling/services/career-page-fetcher.service.js';

describe('CompanyIntelligenceService - Approvals & Edits', () => {
  let service: CompanyIntelligenceService;
  let mockPrisma: any;
  let mockFetcher: any;

  beforeEach(async () => {
    mockPrisma = {
      company: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      category: {
        findMany: jest.fn(),
      },
      companyCategory: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => {
        if (Array.isArray(cb)) return Promise.all(cb);
        return cb(mockPrisma);
      }),
    };

    mockFetcher = {
      fetch: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CompanyIntelligenceService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: CareerPageFetcherService, useValue: mockFetcher },
      ],
    }).compile();

    service = module.get<CompanyIntelligenceService>(CompanyIntelligenceService);
  });

  describe('approve', () => {
    it('throws NotFoundException if company not found', async () => {
      mockPrisma.company.findUnique.mockResolvedValueOnce(null);

      await expect(service.approve('c_nonexistent')).rejects.toThrow(NotFoundException);
    });

    it('approves company, sets active: true and MONITOR_READY if careerUrl exists', async () => {
      mockPrisma.company.findUnique.mockResolvedValueOnce({
        id: 'c_fintech',
        name: 'Dhaka Fintech',
        careerUrl: 'https://fintech.bd/careers',
        website_url: 'https://fintech.bd',
      });

      mockPrisma.company.update.mockResolvedValueOnce({
        id: 'c_fintech',
        name: 'Dhaka Fintech',
        approval_status: 'APPROVED',
        active: true,
      });

      const result = await service.approve('c_fintech');

      expect(result.ok).toBe(true);
      expect(result.approvalStatus).toBe('APPROVED');
      expect(mockPrisma.company.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'c_fintech' },
          data: expect.objectContaining({
            approval_status: 'APPROVED',
            active: true,
            recommended_action: 'MONITOR_READY',
            needs_manual_review: false,
          }),
        }),
      );
    });
  });

  describe('reject', () => {
    it('sets approval_status: REJECTED and active: false with reason', async () => {
      mockPrisma.company.findUnique.mockResolvedValueOnce({
        id: 'c_fake',
        name: 'Spam Co',
      });

      mockPrisma.company.update.mockResolvedValueOnce({
        id: 'c_fake',
        name: 'Spam Co',
        approval_status: 'REJECTED',
        active: false,
      });

      const result = await service.reject('c_fake', 'Not a valid tech employer');

      expect(result.ok).toBe(true);
      expect(result.approvalStatus).toBe('REJECTED');
      expect(mockPrisma.company.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'c_fake' },
          data: expect.objectContaining({
            approval_status: 'REJECTED',
            active: false,
            review_reasons: 'Not a valid tech employer',
          }),
        }),
      );
    });
  });

  describe('getPendingApprovalCount', () => {
    it('returns count of PENDING companies', async () => {
      mockPrisma.company.count.mockResolvedValueOnce(4);

      const result = await service.getPendingApprovalCount();

      expect(result.count).toBe(4);
      expect(mockPrisma.company.count).toHaveBeenCalledWith({
        where: { approval_status: 'PENDING' },
      });
    });
  });

  describe('crawl failure tracking helpers', () => {
    it('getCrawlFailedCount returns count of active MONITOR_READY companies marked crawl_failed', async () => {
      mockPrisma.company.count.mockResolvedValueOnce(80);

      const result = await service.getCrawlFailedCount();

      expect(result.count).toBe(80);
      expect(mockPrisma.company.count).toHaveBeenCalledWith({
        where: {
          active: true,
          recommended_action: 'MONITOR_READY',
          crawl_failed: true,
        },
      });
    });

    it('resetCrawlFailure clears failure state for an existing company', async () => {
      mockPrisma.company.findUnique.mockResolvedValueOnce({ id: 'c_fail', name: 'Fail Co' });
      mockPrisma.company.update.mockResolvedValueOnce({ id: 'c_fail' });

      const result = await service.resetCrawlFailure('c_fail');

      expect(result).toEqual({ ok: true, id: 'c_fail', name: 'Fail Co' });
      expect(mockPrisma.company.update).toHaveBeenCalledWith({
        where: { id: 'c_fail' },
        data: expect.objectContaining({
          crawl_failed: false,
          crawl_failure_count: 0,
          last_crawl_error: null,
          last_crawl_failed_at: null,
        }),
      });
    });

    it('resetCrawlFailure throws NotFoundException when company does not exist', async () => {
      mockPrisma.company.findUnique.mockResolvedValueOnce(null);

      await expect(service.resetCrawlFailure('c_missing')).rejects.toThrow(NotFoundException);
    });
  });
});
