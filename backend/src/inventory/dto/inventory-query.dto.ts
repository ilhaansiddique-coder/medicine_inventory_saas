import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsBoolean, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class InventoryQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Filter by medicine ID' })
  @IsOptional()
  @IsString()
  medicineId?: string;

  @ApiPropertyOptional({ description: 'Filter by warehouse ID' })
  @IsOptional()
  @IsString()
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Filter by batch number' })
  @IsOptional()
  @IsString()
  batchNumber?: string;

  @ApiPropertyOptional({ description: 'Filter by medicine category ID' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ description: 'Filter for expired stock' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isExpired?: boolean;

  @ApiPropertyOptional({ description: 'Filter for low stock items' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isLowStock?: boolean;

  @ApiPropertyOptional({ description: 'Items expiring within N days', type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expiryDays?: number;

  @ApiPropertyOptional({ default: 'updatedAt', description: 'Sort field' })
  @IsOptional()
  @IsString()
  sortBy?: string = 'updatedAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc' = 'desc';
}
