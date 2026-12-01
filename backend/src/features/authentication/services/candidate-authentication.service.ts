import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@app/database';
import type { Prisma } from '@prisma/client';
import { hashLegacyScrypt, verifyLegacyScrypt } from './password.service.js';

export interface CandidatePrincipal {
  id: bigint;
  name: string;
  email: string;
  mustChangePassword: boolean;
  tokenVersion?: number;
}

export type GoogleAuthOutcome =
  | { status: 'AUTHENTICATED'; candidate: CandidatePrincipal }
  | { status: 'PENDING_APPROVAL'; candidateId: bigint; email: string }
  | { status: 'REJECTED'; email: string }
  | { status: 'INACTIVE'; email: string }
  | { status: 'REGISTRATION_DISABLED' }
  | { status: 'REGISTERED_PENDING_APPROVAL'; candidateId: bigint; email: string }
  | { status: 'SUB_MISMATCH'; email: string };

/**
 * Authenticates existing candidates using legacy-compatible scrypt hashes,
 * handles Google OAuth logins and self-registration with admin approval workflow.
 * Supports token version revocation.
 */
@Injectable()
export class CandidateAuthenticationService {
  private readonly logger = new Logger(CandidateAuthenticationService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Fast check for candidate Google sign-up feature enablement.
   * Defaults to true if the setting has not been explicitly toggled.
   */
  async isCandidateSignupEnabled(): Promise<boolean> {
    const setting = await this.prisma.setting.findUnique({
      where: { key: 'candidate_signup_enabled' },
      select: { value: true },
    });
    if (!setting) return true;
    return setting.value.trim().toLowerCase() === 'true';
  }

  /**
   * Look up an active candidate case-insensitively and return only the principal when the password
   * verifies.
   */
  async authenticate(email: string, password: string): Promise<CandidatePrincipal | null> {
    const row = await this.prisma.candidate.findFirst({
      where: { email: { equals: email.trim(), mode: 'insensitive' }, active: true },
      include: { auth: true },
    });
    if (!row?.auth?.passwordHash || !(await verifyLegacyScrypt(password, row.auth.passwordHash)))
      return null;
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      mustChangePassword: row.auth.mustChangePassword,
      tokenVersion: row.auth.token_version,
    };
  }

  /**
   * Reload account activity, password-change state, and token version on each request so
   * admin changes or logouts affect existing sessions immediately.
   */
  async getActiveCandidate(candidateId: bigint): Promise<CandidatePrincipal | null> {
    const row = await this.prisma.candidate.findFirst({
      where: { id: candidateId, active: true },
      include: { auth: true },
    });
    return row
      ? {
          id: row.id,
          name: row.name,
          email: row.email,
          mustChangePassword: row.auth?.mustChangePassword ?? false,
          tokenVersion: row.auth?.token_version ?? 1,
        }
      : null;
  }

  /**
   * Set the candidate’s chosen password, clear the mandatory-change flag, and revoke all
   * active session tokens by incrementing token version.
   */
  async changePassword(candidateId: bigint, password: string): Promise<void> {
    await this.setPassword(candidateId, password, false);
  }

  /**
   * Revoke all existing sessions for a candidate by incrementing the persisted token version.
   */
  async revokeSessions(candidateId: bigint): Promise<void> {
    await this.prisma.candidateAuth.upsert({
      where: { candidateId },
      create: { candidateId, token_version: 2 },
      update: { token_version: { increment: 1 } },
    });
  }

  /**
   * Hash before persistence; atomically increments token_version to invalidate prior sessions.
   */
  async setPassword(
    candidateId: bigint,
    password: string,
    mustChangePassword: boolean,
    database: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const passwordHash = await hashLegacyScrypt(password);
    await database.candidateAuth.upsert({
      where: { candidateId },
      create: { candidateId, passwordHash, mustChangePassword, token_version: 1 },
      update: { passwordHash, mustChangePassword },
    });
  }

  /**
   * Enterprise-grade Google OAuth handler inspired by ferio-nest-prisma:
   * 1. Looks up candidate by linked google_sub in CandidateAuth
   * 2. If not found by google_sub, looks up candidate by case-insensitive email
   * 3. If candidate exists:
   *    - Rejects if linked to a conflicting Google sub
   *    - Rejects if approval_status is PENDING or REJECTED, or active is false
   *    - Links Google sub if not already bound and returns authenticated principal
   * 4. If candidate does not exist:
   *    - Checks if candidate sign-up feature is enabled via SettingsService
   *    - If disabled: returns REGISTRATION_DISABLED
   *    - If enabled: creates candidate with approval_status = 'PENDING', active = false
   *      and candidateAuth record in a single atomic transaction
   *    - Returns REGISTERED_PENDING_APPROVAL
   */
  async handleGoogleAuthentication(input: {
    email: string;
    sub: string;
    name?: string;
  }): Promise<GoogleAuthOutcome> {
    const normalizedEmail = input.email.trim().toLowerCase();

    // 1. Look up candidate by linked Google sub first
    const existingBound = await this.prisma.candidateAuth.findUnique({
      where: { google_sub: input.sub },
      include: { candidate: true },
    });

    if (existingBound) {
      const candidate = existingBound.candidate;
      if (candidate.approval_status === 'PENDING') {
        this.logger.warn(`Candidate ${candidate.id} login blocked: PENDING_APPROVAL`);
        return { status: 'PENDING_APPROVAL', candidateId: candidate.id, email: candidate.email };
      }
      if (candidate.approval_status === 'REJECTED') {
        this.logger.warn(`Candidate ${candidate.id} login blocked: REJECTED`);
        return { status: 'REJECTED', email: candidate.email };
      }
      if (!candidate.active) {
        this.logger.warn(`Candidate ${candidate.id} login blocked: INACTIVE`);
        return { status: 'INACTIVE', email: candidate.email };
      }

      return {
        status: 'AUTHENTICATED',
        candidate: {
          id: candidate.id,
          name: candidate.name,
          email: candidate.email,
          mustChangePassword: existingBound.mustChangePassword,
          tokenVersion: existingBound.token_version,
        },
      };
    }

    // 2. Look up candidate by case-insensitive email
    const candidateByEmail = await this.prisma.candidate.findFirst({
      where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      include: { auth: true },
    });

    if (candidateByEmail) {
      if (candidateByEmail.auth?.google_sub && candidateByEmail.auth.google_sub !== input.sub) {
        this.logger.warn(`Candidate ${candidateByEmail.id} Google sub mismatch`);
        return { status: 'SUB_MISMATCH', email: candidateByEmail.email };
      }

      if (candidateByEmail.approval_status === 'PENDING') {
        this.logger.warn(`Candidate ${candidateByEmail.id} login blocked: PENDING_APPROVAL`);
        return {
          status: 'PENDING_APPROVAL',
          candidateId: candidateByEmail.id,
          email: candidateByEmail.email,
        };
      }
      if (candidateByEmail.approval_status === 'REJECTED') {
        this.logger.warn(`Candidate ${candidateByEmail.id} login blocked: REJECTED`);
        return { status: 'REJECTED', email: candidateByEmail.email };
      }
      if (!candidateByEmail.active) {
        this.logger.warn(`Candidate ${candidateByEmail.id} login blocked: INACTIVE`);
        return { status: 'INACTIVE', email: candidateByEmail.email };
      }

      // Candidate is approved and active: bind Google identity if not already bound
      const updatedAuth = await this.prisma.candidateAuth.upsert({
        where: { candidateId: candidateByEmail.id },
        create: {
          candidateId: candidateByEmail.id,
          google_sub: input.sub,
          google_email: normalizedEmail,
          mustChangePassword: candidateByEmail.auth?.mustChangePassword ?? false,
        },
        update: {
          google_sub: input.sub,
          google_email: normalizedEmail,
          updated_at: new Date(),
        },
      });

      return {
        status: 'AUTHENTICATED',
        candidate: {
          id: candidateByEmail.id,
          name: candidateByEmail.name,
          email: candidateByEmail.email,
          mustChangePassword: updatedAuth.mustChangePassword,
          tokenVersion: updatedAuth.token_version,
        },
      };
    }

    // 3. Candidate does not exist -> Self-registration via Google
    const isSignupEnabled = await this.isCandidateSignupEnabled();
    if (!isSignupEnabled) {
      this.logger.warn(`Candidate registration rejected for ${normalizedEmail}: SIGNUP_DISABLED`);
      return { status: 'REGISTRATION_DISABLED' };
    }

    const name = input.name?.trim() || normalizedEmail.split('@')[0];
    const newCandidate = await this.prisma.$transaction(async (tx) => {
      const created = await tx.candidate.create({
        data: {
          name,
          email: normalizedEmail,
          approval_status: 'PENDING',
          active: false,
          minimum_match_score: 70,
        },
        select: { id: true, email: true },
      });

      await tx.candidateAuth.create({
        data: {
          candidateId: created.id,
          google_sub: input.sub,
          google_email: normalizedEmail,
          mustChangePassword: false,
          token_version: 1,
        },
      });

      return created;
    });

    this.logger.log(
      `New candidate registered via Google: ${newCandidate.email} (id: ${newCandidate.id}), pending approval`,
    );
    return {
      status: 'REGISTERED_PENDING_APPROVAL',
      candidateId: newCandidate.id,
      email: newCandidate.email,
    };
  }

  /**
   * Find an active candidate bound to the verified Google account, or bind an existing active
   * candidate matching the email. Kept for backward compatibility.
   */
  async findOrBindGoogleCandidate(input: {
    email: string;
    sub: string;
    name?: string;
  }): Promise<CandidatePrincipal | null> {
    const outcome = await this.handleGoogleAuthentication(input);
    if (outcome.status === 'AUTHENTICATED') {
      return outcome.candidate;
    }
    return null;
  }
}
