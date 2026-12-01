import { CandidatePasswordChangedGuard } from '../../authentication/guards/candidate-password-changed.guard.js';
import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import {
  CandidateSessionGuard,
  type CandidateRequest,
} from '../../authentication/guards/candidate-session.guard.js';
import { CandidateCompanyQueryDto } from '../dto/candidate-company-query.dto.js';
import { CandidateSuggestCompanyDto } from '../dto/candidate-suggest-company.dto.js';
import { CandidateCompanyService } from '../services/candidate-company.service.js';

/** Candidate-facing company browse and submission endpoints. */
@Controller('candidate/companies')
@UseGuards(CandidateSessionGuard, CandidatePasswordChangedGuard)
export class CandidateCompanyController {
  constructor(private readonly companies: CandidateCompanyService) {}

  /** Pass the trusted principal ID and validated search options to the catalog service. */
  @Get()
  list(
    @Req()
    request: CandidateRequest,
    @Query()
    query: CandidateCompanyQueryDto,
  ) {
    return this.companies.list(request.candidate.id, query);
  }

  /** Submit a new company recommendation for administrative approval. */
  @Post('suggest')
  suggest(
    @Req()
    request: CandidateRequest,
    @Body()
    dto: CandidateSuggestCompanyDto,
  ) {
    return this.companies.suggest(request.candidate.id, dto);
  }

  /** Return all company suggestions submitted by this candidate. */
  @Get('my-submissions')
  mySubmissions(
    @Req()
    request: CandidateRequest,
  ) {
    return this.companies.listSubmissions(request.candidate.id);
  }
}
