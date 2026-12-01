import { IsIn, IsOptional } from 'class-validator';

/** Validates job status slice for taxonomy and match-scope analytics queries. */
export class AnalyticsTaxonomyQueryDto {
  @IsOptional()
  @IsIn(['OPEN', 'CLOSED', 'ALL'])
  jobStatus: 'OPEN' | 'CLOSED' | 'ALL' = 'OPEN';
}

