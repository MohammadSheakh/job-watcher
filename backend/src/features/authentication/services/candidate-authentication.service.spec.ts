import { PrismaService } from '@app/database';
import { CandidateAuthenticationService } from './candidate-authentication.service.js';

describe('CandidateAuthenticationService - Google OAuth & Registration', () => {
  let service: CandidateAuthenticationService;
  const mockPrisma = {
    candidate: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    candidateAuth: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      create: jest.fn(),
    },
    setting: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) => callback(mockPrisma),
    );
    mockPrisma.setting.findUnique.mockResolvedValue({ value: 'true' });
    service = new CandidateAuthenticationService(mockPrisma as unknown as PrismaService);
  });

  describe('handleGoogleAuthentication', () => {
    it('authenticates approved and active candidate found by google_sub', async () => {
      mockPrisma.candidateAuth.findUnique.mockResolvedValue({
        candidateId: 1n,
        token_version: 2,
        mustChangePassword: false,
        candidate: {
          id: 1n,
          name: 'Jane Doe',
          email: 'jane@example.com',
          active: true,
          approval_status: 'APPROVED',
        },
      });

      const result = await service.handleGoogleAuthentication({
        sub: 'google-sub-1',
        email: 'jane@example.com',
      });

      expect(result.status).toBe('AUTHENTICATED');
      if (result.status === 'AUTHENTICATED') {
        expect(result.candidate.id).toBe(1n);
        expect(result.candidate.email).toBe('jane@example.com');
      }
    });

    it('blocks login when candidate found by google_sub is pending approval', async () => {
      mockPrisma.candidateAuth.findUnique.mockResolvedValue({
        candidateId: 2n,
        candidate: {
          id: 2n,
          name: 'Pending User',
          email: 'pending@example.com',
          active: false,
          approval_status: 'PENDING',
        },
      });

      const result = await service.handleGoogleAuthentication({
        sub: 'google-sub-pending',
        email: 'pending@example.com',
      });

      expect(result.status).toBe('PENDING_APPROVAL');
      if (result.status === 'PENDING_APPROVAL') {
        expect(result.candidateId).toBe(2n);
      }
    });

    it('blocks login when candidate found by google_sub is rejected', async () => {
      mockPrisma.candidateAuth.findUnique.mockResolvedValue({
        candidateId: 3n,
        candidate: {
          id: 3n,
          name: 'Rejected User',
          email: 'rejected@example.com',
          active: false,
          approval_status: 'REJECTED',
        },
      });

      const result = await service.handleGoogleAuthentication({
        sub: 'google-sub-rejected',
        email: 'rejected@example.com',
      });

      expect(result.status).toBe('REJECTED');
    });

    it('blocks login when candidate found by google_sub is inactive', async () => {
      mockPrisma.candidateAuth.findUnique.mockResolvedValue({
        candidateId: 4n,
        candidate: {
          id: 4n,
          name: 'Inactive User',
          email: 'inactive@example.com',
          active: false,
          approval_status: 'APPROVED',
        },
      });

      const result = await service.handleGoogleAuthentication({
        sub: 'google-sub-inactive',
        email: 'inactive@example.com',
      });

      expect(result.status).toBe('INACTIVE');
    });

    it('links google_sub to existing approved candidate matching email', async () => {
      mockPrisma.candidateAuth.findUnique.mockResolvedValue(null);
      mockPrisma.candidate.findFirst.mockResolvedValue({
        id: 5n,
        name: 'Existing Admin-Added Candidate',
        email: 'admin.added@example.com',
        active: true,
        approval_status: 'APPROVED',
        auth: null,
      });

      mockPrisma.candidateAuth.upsert.mockResolvedValue({
        candidateId: 5n,
        token_version: 1,
        mustChangePassword: false,
      });

      const result = await service.handleGoogleAuthentication({
        sub: 'google-sub-5',
        email: 'ADMIN.ADDED@EXAMPLE.COM',
      });

      expect(result.status).toBe('AUTHENTICATED');
      if (result.status === 'AUTHENTICATED') {
        expect(result.candidate.id).toBe(5n);
      }
      expect(mockPrisma.candidateAuth.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { candidateId: 5n },
          create: expect.objectContaining({
            candidateId: 5n,
            google_sub: 'google-sub-5',
            google_email: 'admin.added@example.com',
          }),
        }),
      );
    });

    it('rejects binding if email is already bound to a different Google sub', async () => {
      mockPrisma.candidateAuth.findUnique.mockResolvedValue(null);
      mockPrisma.candidate.findFirst.mockResolvedValue({
        id: 6n,
        name: 'Conflict User',
        email: 'conflict@example.com',
        active: true,
        approval_status: 'APPROVED',
        auth: { google_sub: 'different-sub' },
      });

      const result = await service.handleGoogleAuthentication({
        sub: 'attacker-sub',
        email: 'conflict@example.com',
      });

      expect(result.status).toBe('SUB_MISMATCH');
    });

    it('rejects new candidate registration when signup feature is disabled by admin', async () => {
      mockPrisma.candidateAuth.findUnique.mockResolvedValue(null);
      mockPrisma.candidate.findFirst.mockResolvedValue(null);
      mockPrisma.setting.findUnique.mockResolvedValue({ value: 'false' });

      const result = await service.handleGoogleAuthentication({
        sub: 'new-sub',
        email: 'brandnew@example.com',
        name: 'Brand New',
      });

      expect(result.status).toBe('REGISTRATION_DISABLED');
      expect(mockPrisma.candidate.create).not.toHaveBeenCalled();
    });

    it('creates new candidate in PENDING status when signup feature is enabled', async () => {
      mockPrisma.candidateAuth.findUnique.mockResolvedValue(null);
      mockPrisma.candidate.findFirst.mockResolvedValue(null);
      mockPrisma.setting.findUnique.mockResolvedValue({ value: 'true' });

      mockPrisma.candidate.create.mockResolvedValue({
        id: 100n,
        email: 'newuser@example.com',
      });
      mockPrisma.candidateAuth.create.mockResolvedValue({
        candidateId: 100n,
      });

      const result = await service.handleGoogleAuthentication({
        sub: 'new-google-sub-100',
        email: 'NewUser@example.com ',
        name: 'New Candidate',
      });

      expect(result.status).toBe('REGISTERED_PENDING_APPROVAL');
      if (result.status === 'REGISTERED_PENDING_APPROVAL') {
        expect(result.candidateId).toBe(100n);
        expect(result.email).toBe('newuser@example.com');
      }

      expect(mockPrisma.candidate.create).toHaveBeenCalledWith({
        data: {
          name: 'New Candidate',
          email: 'newuser@example.com',
          approval_status: 'PENDING',
          active: false,
          minimum_match_score: 70,
        },
        select: { id: true, email: true },
      });

      expect(mockPrisma.candidateAuth.create).toHaveBeenCalledWith({
        data: {
          candidateId: 100n,
          google_sub: 'new-google-sub-100',
          google_email: 'newuser@example.com',
          mustChangePassword: false,
          token_version: 1,
        },
      });
    });
  });
});
