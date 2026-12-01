import { IsIn, IsOptional } from 'class-validator';

/** Validates category breakdown queries by match scope and job status. */
export class CandidateJobsCategoriesQueryDto {
  @IsOptional()
  @IsIn(['all', 'job', 'company'])
  categoryScope?: 'all' | 'job' | 'company' = 'all';

  @IsOptional()
  @IsIn(['OPEN', 'CLOSED'])
  status?: 'OPEN' | 'CLOSED' = 'OPEN';
}

