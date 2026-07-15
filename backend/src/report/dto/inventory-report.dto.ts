import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsDateString } from 'class-validator';

export class InventoryReportDto {
  @ApiPropertyOptional({ description: 'Filter by warehouse ID' })
  @IsOptional()
  @IsString()
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Filter by medicine category ID' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Filter by medicine ID' })
  @IsOptional()
  @IsString()
  medicineId?: string;

  @ApiPropertyOptional({ description: 'Start date for stock movement analysis' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date for stock movement analysis' })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}
