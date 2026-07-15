import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateStockDto {
  @ApiPropertyOptional({ example: 5.50, description: 'Cost price per unit' })
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  costPrice?: number;

  @ApiPropertyOptional({ example: 12.99, description: 'Selling price' })
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  sellingPrice?: number;

  @ApiPropertyOptional({ example: 15.00 })
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  mrp?: number;

  @ApiPropertyOptional({ example: 10, description: 'Minimum stock level before alert' })
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  minStockLevel?: number;

  @ApiPropertyOptional({ example: 200, description: 'Maximum stock level' })
  @IsOptional()
  @Min(0)
  @Type(() => Number)
  maxStockLevel?: number;

  @ApiPropertyOptional({ description: 'Storage location in warehouse' })
  @IsOptional()
  @IsString()
  location?: string;
}
