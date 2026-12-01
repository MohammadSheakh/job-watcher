import { IsNotEmpty, IsString } from 'class-validator';

/**
 * Enterprise payload for permanently purging all crawl log telemetry records.
 * Explicit confirmation token is required as a safeguard against accidental triggers.
 */
export class PurgeCrawlLogsDto {
  @IsString()
  @IsNotEmpty()
  confirmation!: string;
}
