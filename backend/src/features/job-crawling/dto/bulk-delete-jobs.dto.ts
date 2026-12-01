import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export type JobBulkDeleteMode = 'soft' | 'hard' | 'restore';

/**
 * Enterprise payload for bulk job deletion and lifecycle maintenance.
 * Explicit confirmation token is required as a critical safety safeguard against accidental triggers.
 */
export class BulkDeleteJobsDto {
  @IsIn(['soft', 'hard', 'restore'])
  mode!: JobBulkDeleteMode;

  @IsString()
  @IsNotEmpty()
  confirmation!: string;
}
