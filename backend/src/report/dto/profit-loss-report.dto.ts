import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsDateString } from 'class-validator';

export class ProfitLossReportDto {
  @ApiPropertyOptional({ description: 'Start date for report range' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date for report range' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Filter by medicine category ID' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Filter by medicine ID' })
  @IsOptional()
  @IsString()
  medicineId?: string;

  @ApiPropertyOptional({ description: 'Filter by branch ID' })
  @IsOptional()
  @IsString()
  branchId?: string;

  @ApiPropertyOptional({ enum: ['category', 'medicine', 'branch'], default: 'category' })
  @IsOptional()
  @IsString()
  groupBy?: 'category' | 'medicine' | 'branch' = 'category';
}
