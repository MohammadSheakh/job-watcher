import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@app/database';
import type { Prisma } from '@prisma/client';
import { AppConfigService } from '../../../config/config.service.js';
import { CandidateAuthenticationService } from '../../authentication/services/candidate-authentication.service.js';
import { SettingsService } from '../../settings/services/settings.service.js';
import { EmailTransportService } from '../../notifications/services/email-transport.service.js';
import { SaveCandidateDto } from '../dto/save-candidate.dto.js';

/**
 * Manages candidate accounts; profile writes and authentication initialization/reset share one
 * transaction.
 */
@Injectable()
export class AdminCandidatesService {
  private readonly logger = new Logger(AdminCandidatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly authentication: CandidateAuthenticationService,
    private readonly settings: SettingsService,
    private readonly emailTransport: EmailTransportService,
  ) {}

  /**
   * List candidates with optional approval/activity filtering and expose authentication
   * availability as booleans rather than password hashes or Google identifiers.
   */
  async list(statusFilter?: string) {
    const where: Prisma.CandidateWhereInput = {};
    if (statusFilter === 'pending') {
      where.approval_status = 'PENDING';
    } else if (statusFilter === 'active') {
      where.active = true;
      where.approval_status = 'APPROVED';
    } else if (statusFilter === 'inactive') {
      where.active = false;
    }

    const candidates = await this.prisma.candidate.findMany({
      where,
      include: { auth: { select: { passwordHash: true, google_sub: true } } },
      orderBy: [{ created_at: 'desc' }, { name: 'asc' }],
    });
    return candidates.map((candidate) => this.toResponse(candidate));
  }

  /** Resolve a validated candidate ID and return the administrator-safe profile projection. */
  async get(id: string) {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: this.id(id) },
      include: { auth: { select: { passwordHash: true, google_sub: true } } },
    });
    if (!candidate)
      throw new NotFoundException({
        code: 'CANDIDATE_NOT_FOUND',
        message: 'Candidate was not found.',
      });
    return this.toResponse(candidate);
  }

  /**
   * Create the profile and initialize a hashed password atomically; new accounts must change the
   * administrator-provided password.
   */
  async create(input: SaveCandidateDto): Promise<{ id: string }> {
    return this.prisma.$transaction(async (transaction) => {
      const candidate = await this.save(transaction, input);
      await this.ensurePassword(transaction, candidate.id, input.newPassword);
      return { id: candidate.id.toString() };
    });
  }

  /**
   * Save profile changes with any password reset atomically; ordinary edits preserve an existing
   * password.
   */
  async update(id: string, input: SaveCandidateDto): Promise<void> {
    const candidateId = this.id(id);
    await this.prisma.$transaction(async (transaction) => {
      const candidate = await this.save(transaction, input, candidateId);
      await this.ensurePassword(transaction, candidate.id, input.newPassword);
    });
  }

  /**
   * Normalize form values and persist through the caller’s transaction; translate duplicate emails
   * into HTTP 409.
   */
  private async save(transaction: Prisma.TransactionClient, input: SaveCandidateDto, id?: bigint) {
    const name = input.name.trim();
    if (!name)
      throw new BadRequestException({
        code: 'CANDIDATE_NAME_REQUIRED',
        message: 'Candidate name is required.',
      });
    const email = input.email.trim().toLowerCase();
    const clean = (value: string | undefined) => value?.trim() || null;
    const excluded = [
      ...new Set(input.excludedCategories.map((value) => value.trim()).filter(Boolean)),
    ];
    const excludedSet = new Set(excluded);
    const preferred = [
      ...new Set(
        input.preferredCategories
          .map((value) => value.trim())
          .filter((value) => value && !excludedSet.has(value)),
      ),
    ];
    const data = {
      name,
      email,
      expertise: clean(input.expertise),
      skills: clean(input.skills),
      experience_level: clean(input.experienceLevel),
      experience_years: input.experienceYears ?? null,
      preferred_locations: clean(input.preferredLocations),
      excluded_locations: clean(input.excludedLocations),
      preferred_work_modes: [...new Set(input.preferredWorkModes ?? [])].join(', ') || null,
      preferred_categories: preferred.join(', ') || null,
      excluded_categories: excluded.join(', ') || null,
      minimum_match_score: input.minimumMatchScore,
      active: input.active,
      updated_at: new Date(),
    };
    try {
      if (id) {
        const result = await transaction.candidate.updateMany({ where: { id }, data });
        if (result.count !== 1)
          throw new NotFoundException({
            code: 'CANDIDATE_NOT_FOUND',
            message: 'Candidate was not found.',
          });
        return { id };
      }
      return await transaction.candidate.create({
        data: {
          ...data,
          approval_status: 'APPROVED',
          approved_at: new Date(),
        },
        select: { id: true },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        throw new ConflictException({
          code: 'CANDIDATE_EMAIL_EXISTS',
          message: 'A candidate already uses this email address.',
        });
      throw error;
    }
  }

  /**
   * Reset an explicit password or initialize a missing one; never replace an existing hash on a
   * normal profile edit.
   */
  private async ensurePassword(
    transaction: Prisma.TransactionClient,
    candidateId: bigint,
    explicit?: string,
  ): Promise<void> {
    if (explicit) {
      await this.authentication.setPassword(candidateId, explicit, true, transaction);
      return;
    }
    const auth = await transaction.candidateAuth.findUnique({
      where: { candidateId },
      select: { passwordHash: true },
    });
    if (!auth?.passwordHash)
      await this.authentication.setPassword(
        candidateId,
        this.config.app.defaultCandidatePassword,
        true,
        transaction,
      );
  }

  /**
   * Reject non-decimal, non-positive, and out-of-range identifiers before passing them to
   * PostgreSQL bigint queries.
   */
  private id(value: string): bigint {
    if (!/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n) {
      throw new BadRequestException({
        code: 'INVALID_CANDIDATE_ID',
        message: 'Candidate ID is invalid.',
      });
    }
    return BigInt(value);
  }

  /**
   * Approve a candidate account: marks approval_status as APPROVED, sets active to true,
   * stamps approved_at, and sends an approval notification email if email sending is enabled.
   */
  async approve(id: string): Promise<{ ok: true; emailSent: boolean; message: string }> {
    const candidateId = this.id(id);
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      select: { id: true, name: true, email: true, approval_status: true, active: true },
    });

    if (!candidate) {
      throw new NotFoundException({
        code: 'CANDIDATE_NOT_FOUND',
        message: 'Candidate was not found.',
      });
    }

    const now = new Date();
    await this.prisma.candidate.update({
      where: { id: candidateId },
      data: {
        approval_status: 'APPROVED',
        active: true,
        approved_at: now,
        rejected_at: null,
        updated_at: now,
      },
    });

    let emailSent = false;
    let emailNotice = '';
    try {
      const settings = await this.settings.get();
      if (settings.emailEnabled) {
        await this.sendApprovalEmail(candidate);
        emailSent = true;
      } else {
        emailNotice = ' (Email sending is disabled in Settings)';
        this.logger.log(
          `Email sending disabled in settings; approval email skipped for ${candidate.email}`,
        );
      }
    } catch (err) {
      emailNotice = ` (Email delivery skipped/failed: ${(err as Error).message})`;
      this.logger.error(
        `Failed to send approval email to ${candidate.email}: ${(err as Error).message}`,
      );
    }

    return {
      ok: true,
      emailSent,
      message: emailSent
        ? `Candidate ${candidate.name} approved and notified via email.`
        : `Candidate ${candidate.name} approved.${emailNotice}`,
    };
  }

  /**
   * Reject a candidate registration: marks approval_status as REJECTED, sets active to false,
   * stamps rejected_at, and revokes any active sessions immediately.
   */
  async reject(id: string): Promise<{ ok: true; message: string }> {
    const candidateId = this.id(id);
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      select: { id: true, name: true },
    });

    if (!candidate) {
      throw new NotFoundException({
        code: 'CANDIDATE_NOT_FOUND',
        message: 'Candidate was not found.',
      });
    }

    const now = new Date();
    await this.prisma.candidate.update({
      where: { id: candidateId },
      data: {
        approval_status: 'REJECTED',
        active: false,
        rejected_at: now,
        updated_at: now,
      },
    });

    await this.authentication.revokeSessions(candidateId);

    return {
      ok: true,
      message: `Candidate ${candidate.name} has been rejected.`,
    };
  }

  /**
   * Sends a transactional notification email welcoming the approved candidate and
   * directing them to log into the candidate portal.
   */
  private async sendApprovalEmail(candidate: { name: string; email: string }): Promise<void> {
    const frontend = this.getFrontendOrigin();
    const loginUrl = `${frontend}/candidate/login`;
    const candidateName = candidate.name?.trim() || 'Candidate';

    const text = [
      `Hello ${candidateName},`,
      '',
      'Great news! Your Job Intelligence candidate account has been approved by the administrator.',
      'You can now sign in to your candidate portal using your Google account:',
      '',
      loginUrl,
      '',
      'Once signed in, you can configure your job search preferences, explore matched job opportunities, and track company pipelines.',
      '',
      'Best regards,',
      'The Job Intelligence Team',
    ].join('\n');

    const escapeHtml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Account Approved</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
  <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
    <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; margin-bottom: 8px;">
      Job Intelligence · Candidate Portal
    </div>
    <h1 style="font-size: 22px; font-weight: 800; color: #0f172a; margin: 0 0 16px 0; letter-spacing: -0.02em;">
      Your account has been approved!
    </h1>
    <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 20px 0;">
      Hello <strong>${escapeHtml(candidateName)}</strong>,
    </p>
    <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 24px 0;">
      The administrator has reviewed and approved your candidate account. You can now log in to the portal using your Google account to discover matched opportunities and track company vacancies.
    </p>
    <div style="margin: 28px 0; text-align: left;">
      <a href="${loginUrl}" style="background-color: #0f172a; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 9999px; font-size: 13px; font-weight: 600; display: inline-block;">
        Log In to Candidate Portal &rarr;
      </a>
    </div>
    <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 28px 0;" />
    <p style="font-size: 12px; color: #94a3b8; line-height: 1.5; margin: 0;">
      If you did not request this account, please ignore this email or contact support.
    </p>
  </div>
</body>
</html>
    `.trim();

    await this.emailTransport.send({
      to: candidate.email,
      subject: 'Your Job Intelligence account has been approved',
      text,
      html,
    });
  }

  private getFrontendOrigin(): string {
    const raw = process.env.FRONTEND_ORIGIN?.trim();
    if (raw) return raw.split(',')[0].trim().replace(/\/$/, '');
    return 'http://localhost:3000';
  }

  /**
   * Serialize bigint IDs and authentication flags while keeping credential material out of API
   * responses.
   */
  private toResponse(candidate: {
    id: bigint;
    name: string;
    email: string;
    expertise: string | null;
    skills: string | null;
    experience_level: string | null;
    experience_years?: number | null;
    preferred_locations: string | null;
    excluded_locations: string | null;
    preferred_work_modes: string | null;
    preferred_categories: string | null;
    excluded_categories: string | null;
    minimum_match_score: number;
    active: boolean;
    approval_status?: string;
    approved_at?: Date | null;
    rejected_at?: Date | null;
    created_at?: Date;
    auth: { passwordHash: string | null; google_sub: string | null } | null;
  }) {
    return {
      id: candidate.id.toString(),
      name: candidate.name,
      email: candidate.email,
      expertise: candidate.expertise,
      skills: candidate.skills,
      experienceLevel: candidate.experience_level,
      experienceYears: candidate.experience_years ?? null,
      preferredLocations: candidate.preferred_locations,
      excludedLocations: candidate.excluded_locations,
      preferredWorkModes: candidate.preferred_work_modes,
      preferredCategories: candidate.preferred_categories,
      excludedCategories: candidate.excluded_categories,
      minimumMatchScore: candidate.minimum_match_score,
      active: candidate.active,
      approvalStatus: candidate.approval_status ?? 'APPROVED',
      approvedAt: candidate.approved_at?.toISOString() ?? null,
      rejectedAt: candidate.rejected_at?.toISOString() ?? null,
      createdAt: candidate.created_at?.toISOString() ?? new Date().toISOString(),
      hasPassword: Boolean(candidate.auth?.passwordHash),
      hasGoogle: Boolean(candidate.auth?.google_sub),
    };
  }
}
