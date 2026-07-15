import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsDateString } from 'class-validator';

export class TaxReportDto {
  @ApiPropertyOptional({ description: 'Start date for report range' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date for report range' })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}
