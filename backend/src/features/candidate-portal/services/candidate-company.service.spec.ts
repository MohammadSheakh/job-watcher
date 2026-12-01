/* eslint-disable @typescript-eslint/no-explicit-any */
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { CandidateCompanyService } from './candidate-company.service.js';
import { PrismaService } from '@app/database';

describe('CandidateCompanyService - Company Suggestions', () => {
  let service: CandidateCompanyService;
  let mockPrisma: any;

  beforeEach(async () => {
    mockPrisma = {
      company: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },
      category: {
        findMany: jest.fn(),
      },
      companyCategory: {
        createMany: jest.fn(),
      },
      candidate_company_state: {
        create: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => {
        if (Array.isArray(cb)) return Promise.all(cb);
        return cb(mockPrisma);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [CandidateCompanyService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    service = module.get<CandidateCompanyService>(CandidateCompanyService);
  });

  describe('suggest', () => {
    it('rejects empty company name', async () => {
      await expect(service.suggest(BigInt(10), { name: '   ' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects duplicate company name', async () => {
      mockPrisma.company.findFirst.mockResolvedValueOnce({
        id: 'c_existing',
        name: 'Existing Tech Ltd',
        approval_status: 'APPROVED',
      });

      await expect(
        service.suggest(BigInt(10), {
          name: 'Existing Tech Ltd',
          careerUrl: 'https://example.com/careers',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('successfully creates company with PENDING status and active: false', async () => {
      mockPrisma.company.findFirst.mockResolvedValueOnce(null);
      mockPrisma.company.findUnique.mockResolvedValueOnce(null);
      mockPrisma.category.findMany.mockResolvedValueOnce([{ id: BigInt(1), name: 'Fintech' }]);

      const result = await service.suggest(BigInt(10), {
        name: 'Dhaka Fintech Lab',
        websiteUrl: 'https://fintechlab.bd',
        careerUrl: 'https://fintechlab.bd/careers',
        location: 'Dhaka, Bangladesh',
        notes: 'Great startup, actively hiring senior backend engineers',
        categories: ['Fintech'],
      });

      expect(result.ok).toBe(true);
      expect(result.approvalStatus).toBe('PENDING');
      expect(mockPrisma.company.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Dhaka Fintech Lab',
            approval_status: 'PENDING',
            active: false,
            suggested_by_candidate_id: BigInt(10),
            submission_notes: 'Great startup, actively hiring senior backend engineers',
            recommended_action: 'MONITOR_READY',
          }),
        }),
      );
    });
  });

  describe('listSubmissions', () => {
    it('returns candidate submitted companies with approval status', async () => {
      mockPrisma.company.findMany.mockResolvedValueOnce([
        {
          id: 'c_fintech',
          name: 'Fintech Lab',
          website_url: 'https://example.com',
          careerUrl: 'https://example.com/careers',
          location: 'Dhaka',
          approval_status: 'PENDING',
          created_at: new Date('2026-11-10T10:00:00Z'),
          approved_at: null,
          rejected_at: null,
          submission_notes: 'Fast growing',
          categories: [{ category: { name: 'Fintech' } }],
        },
      ]);

      const submissions = await service.listSubmissions(BigInt(10));

      expect(submissions).toHaveLength(1);
      expect(submissions[0].name).toBe('Fintech Lab');
      expect(submissions[0].approvalStatus).toBe('PENDING');
    });
  });

  describe('list (public catalog)', () => {
    it('enforces approval_status: APPROVED so unapproved companies are excluded', async () => {
      mockPrisma.company.findMany.mockResolvedValueOnce([]);
      mockPrisma.company.count.mockResolvedValueOnce(0);

      await service.list(BigInt(10), { page: 1, pageSize: 25 });

      expect(mockPrisma.company.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            active: true,
            approval_status: 'APPROVED',
          }),
        }),
      );
    });
  });
});
