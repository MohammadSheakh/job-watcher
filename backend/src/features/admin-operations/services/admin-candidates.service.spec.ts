import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/database';
import { AppConfigService } from '../../../config/config.service.js';
import { CandidateAuthenticationService } from '../../authentication/services/candidate-authentication.service.js';
import { SettingsService } from '../../settings/services/settings.service.js';
import { EmailTransportService } from '../../notifications/services/email-transport.service.js';
import { AdminCandidatesService } from './admin-candidates.service.js';

describe('AdminCandidatesService - Candidate Approval & Management', () => {
  let service: AdminCandidatesService;
  const mockPrisma = {
    candidate: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    candidateAuth: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockConfig = {
    app: {
      defaultCandidatePassword: 'ChangeMe123!',
    },
  };

  const mockAuth = {
    setPassword: jest.fn().mockResolvedValue(undefined),
    revokeSessions: jest.fn().mockResolvedValue(undefined),
  };

  const mockSettings = {
    get: jest.fn().mockResolvedValue({ emailEnabled: true }),
  };

  const mockEmailTransport = {
    send: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb(mockPrisma),
    );
    service = new AdminCandidatesService(
      mockPrisma as unknown as PrismaService,
      mockConfig as unknown as AppConfigService,
      mockAuth as unknown as CandidateAuthenticationService,
      mockSettings as unknown as SettingsService,
      mockEmailTransport as unknown as EmailTransportService,
    );
  });

  describe('approve', () => {
    it('approves a candidate and sends approval email when email is enabled', async () => {
      mockPrisma.candidate.findUnique.mockResolvedValue({
        id: 10n,
        name: 'Jane Doe',
        email: 'jane@example.com',
        approval_status: 'PENDING',
        active: false,
      });

      mockPrisma.candidate.update.mockResolvedValue({
        id: 10n,
        approval_status: 'APPROVED',
        active: true,
      });

      const result = await service.approve('10');

      expect(result.ok).toBe(true);
      expect(result.emailSent).toBe(true);
      expect(mockPrisma.candidate.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10n },
          data: expect.objectContaining({
            approval_status: 'APPROVED',
            active: true,
          }),
        }),
      );
      expect(mockEmailTransport.send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'jane@example.com',
          subject: expect.stringContaining('approved'),
        }),
      );
    });

    it('approves candidate but does not throw if email fails', async () => {
      mockPrisma.candidate.findUnique.mockResolvedValue({
        id: 11n,
        name: 'John Doe',
        email: 'john@example.com',
        approval_status: 'PENDING',
        active: false,
      });
      mockEmailTransport.send.mockRejectedValue(new Error('SMTP connection refused'));

      const result = await service.approve('11');

      expect(result.ok).toBe(true);
      expect(result.emailSent).toBe(false);
    });

    it('throws NotFoundException when candidate ID does not exist', async () => {
      mockPrisma.candidate.findUnique.mockResolvedValue(null);

      await expect(service.approve('999')).rejects.toThrow(NotFoundException);
    });
  });

  describe('reject', () => {
    it('rejects a candidate and revokes active sessions', async () => {
      mockPrisma.candidate.findUnique.mockResolvedValue({
        id: 20n,
        name: 'Spam User',
        email: 'spam@example.com',
      });

      const result = await service.reject('20');

      expect(result.ok).toBe(true);
      expect(mockPrisma.candidate.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 20n },
          data: expect.objectContaining({
            approval_status: 'REJECTED',
            active: false,
          }),
        }),
      );
      expect(mockAuth.revokeSessions).toHaveBeenCalledWith(20n);
    });
  });

  describe('create (Admin-created candidate)', () => {
    it('automatically sets approval_status to APPROVED for admin-created candidate', async () => {
      mockPrisma.candidate.create.mockResolvedValue({ id: 50n });

      const result = await service.create({
        name: 'Admin Created Candidate',
        email: 'created@example.com',
        preferredCategories: [],
        excludedCategories: [],
        minimumMatchScore: 70,
        active: true,
      });

      expect(result).toEqual({ id: '50' });
      expect(mockPrisma.candidate.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Admin Created Candidate',
            email: 'created@example.com',
            approval_status: 'APPROVED',
            active: true,
          }),
        }),
      );
    });
  });
});
