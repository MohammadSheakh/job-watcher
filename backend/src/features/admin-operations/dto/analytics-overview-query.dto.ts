import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional } from 'class-validator';

/** Validates bounded lookback window options for admin analytics overview queries. */
export class AnalyticsOverviewQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn([0, 7, 30, 90])
  windowDays = 30;
}

