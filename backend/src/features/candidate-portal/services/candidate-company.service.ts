import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@app/database';
import {
  CandidateCompanyQueryDto,
  CandidateTrackingFilter,
} from '../dto/candidate-company-query.dto.js';
import { CandidateSuggestCompanyDto } from '../dto/candidate-suggest-company.dto.js';

/**
 * Candidate-scoped company exploration and submission workflow.
 * Manages tracking states (PLANNING, APPLIED, EXCLUDED) and candidate company suggestions.
 */
@Injectable()
export class CandidateCompanyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Apply bounded search/category/location/status filters and paginate company results.
   * If page is undefined, returns flat array for backward-compatibility.
   */
  async list(candidateId: bigint, query: CandidateCompanyQueryDto) {
    const q = query.q?.trim();
    const category = query.category?.trim();
    const location = query.location?.trim();
    const status = query.status;

    const where: Prisma.CompanyWhereInput = {
      active: true,
      approval_status: 'APPROVED',
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { location: { contains: q, mode: 'insensitive' } },
              { tech_stack: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(category ? { categories: { some: { category: { name: category } } } } : {}),
      ...(location ? { location: { contains: location, mode: 'insensitive' } } : {}),
      ...(status && status !== CandidateTrackingFilter.ALL
        ? status === CandidateTrackingFilter.UNTRACKED
          ? { candidate_company_state: { none: { candidate_id: candidateId } } }
          : {
              candidate_company_state: {
                some: { candidate_id: candidateId, status },
              },
            }
        : {}),
    };

    const pageSize = query.pageSize ?? query.limit ?? 25;
    const isPaginated = query.page !== undefined;
    const skip = isPaginated ? (query.page! - 1) * pageSize : 0;
    const take = pageSize;

    const rowsQuery = this.prisma.company.findMany({
      where,
      select: {
        id: true,
        name: true,
        website_url: true,
        careerUrl: true,
        location: true,
        categories: { include: { category: { select: { name: true } } } },
        candidate_company_state: {
          where: { candidate_id: candidateId },
          select: { status: true, last_applied_at: true, reapply_count: true, notes: true },
        },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip,
      take,
    });
    // Legacy array consumers need no full-catalog count.
    const [total, rows] = isPaginated
      ? await this.prisma.$transaction([this.prisma.company.count({ where }), rowsQuery])
      : ([0, await rowsQuery] as const);

    const mappedRows = rows.map((row) => {
      const state = row.candidate_company_state[0];
      return {
        id: row.id,
        name: row.name,
        websiteUrl: row.website_url,
        careerUrl: row.careerUrl,
        location: row.location,
        categories: row.categories
          .map((item) => item.category.name)
          .filter((name) => name !== 'Other'),
        trackingStatus: state?.status ?? null,
        lastAppliedAt: state?.last_applied_at?.toISOString().slice(0, 10) ?? null,
        reapplyCount: state?.reapply_count ?? 0,
        notes: state?.notes ?? null,
      };
    });

    if (!isPaginated) {
      return mappedRows;
    }

    return {
      total,
      page: query.page!,
      pageSize,
      totalPages: Math.ceil(total / pageSize) || 1,
      rows: mappedRows,
    };
  }

  /**
   * Submit a new company recommendation from a candidate.
   * Stored with PENDING approval status and hidden from public catalog until approved by administrator.
   */
  async suggest(candidateId: bigint, input: CandidateSuggestCompanyDto) {
    const name = input.name.trim();
    if (!name) {
      throw new BadRequestException({
        code: 'COMPANY_NAME_REQUIRED',
        message: 'Company name is required.',
      });
    }

    // Check if company already exists
    const existing = await this.prisma.company.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
      select: { id: true, name: true, approval_status: true },
    });
    if (existing) {
      throw new BadRequestException({
        code: 'COMPANY_ALREADY_EXISTS',
        message: `Company "${existing.name}" is already in the directory (${existing.approval_status === 'PENDING' ? 'under review' : 'available'}).`,
      });
    }

    const clean = (val?: string) => val?.trim() || null;
    const websiteUrl = clean(input.websiteUrl);
    const careerUrl = clean(input.careerUrl);
    const linkedinUrl = clean(input.linkedinUrl);
    const location = clean(input.location);
    const techStack = clean(input.techStack);
    const notes = clean(input.notes);

    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30);
    const prefix = baseSlug ? `c_${baseSlug}` : 'c_company';
    let id = prefix;
    const slugCollision = await this.prisma.company.findUnique({
      where: { id },
      select: { id: true },
    });
    if (slugCollision) {
      id = `${prefix}_${Date.now().toString(36)}`;
    }

    const recommendedAction = careerUrl
      ? 'MONITOR_READY'
      : websiteUrl
        ? 'FIND_CAREER_PAGE'
        : 'NO_HIRING_PAGE_FOUND';

    const names = [...new Set((input.categories ?? []).map((c) => c.trim()).filter(Boolean))];
    const requested = names.length ? names : ['Other'];
    const categories = await this.prisma.category.findMany({
      where: { name: { in: requested } },
      select: { id: true },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.company.create({
        data: {
          id,
          name,
          website_url: websiteUrl,
          careerUrl: careerUrl,
          linkedin_url: linkedinUrl,
          location,
          tech_stack: techStack,
          notes,
          recommended_action: recommendedAction,
          active: false, // Inactive until approved
          approval_status: 'PENDING',
          suggested_by_candidate_id: candidateId,
          submission_notes: notes,
          needs_manual_review: true,
          review_reasons: 'Candidate submission awaiting administrator approval',
        },
      });

      if (categories.length > 0) {
        await tx.companyCategory.createMany({
          data: categories.map((cat) => ({
            companyId: id,
            categoryId: cat.id,
            source: 'candidate',
          })),
        });
      }

      // Automatically add to candidate's own tracking state
      await tx.candidate_company_state.create({
        data: {
          candidate_id: candidateId,
          company_id: id,
          status: 'PLANNING',
          notes: notes ? `Suggested company: ${notes}` : 'Suggested company (Pending approval)',
        },
      });
    });

    return {
      ok: true,
      id,
      name,
      approvalStatus: 'PENDING',
      message:
        'Company submitted successfully. It will be publicly listed once approved by the administrator.',
    };
  }

  /**
   * Return all companies submitted by this candidate and their current approval status.
   */
  async listSubmissions(candidateId: bigint) {
    const rows = await this.prisma.company.findMany({
      where: { suggested_by_candidate_id: candidateId },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        name: true,
        website_url: true,
        careerUrl: true,
        location: true,
        approval_status: true,
        created_at: true,
        approved_at: true,
        rejected_at: true,
        submission_notes: true,
        categories: {
          include: { category: { select: { name: true } } },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      websiteUrl: row.website_url,
      careerUrl: row.careerUrl,
      location: row.location,
      approvalStatus: row.approval_status,
      createdAt: row.created_at,
      approvedAt: row.approved_at,
      rejectedAt: row.rejected_at,
      submissionNotes: row.submission_notes,
      categories: row.categories.map((c) => c.category.name).filter((n) => n !== 'Other'),
    }));
  }
}
