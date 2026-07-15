import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsInt, Min, IsEnum, IsDecimal } from 'class-validator';
import { InventoryStrategy } from '@prisma/client';

export class InventoryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  medicineId: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  warehouseId: string;

  @ApiProperty({ example: 'BATCH-001' })
  @IsString()
  @IsNotEmpty()
  batchNumber: string;

  @ApiProperty({ example: 100 })
  @IsInt()
  @Min(0)
  quantity: number;

  @ApiProperty({ required: false, default: 10 })
  @IsOptional()
  @IsInt()
  @Min(0)
  minStockLevel?: number;

  @ApiProperty({ required: false, default: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  maxStockLevel?: number;

  @ApiProperty({ example: 10.50 })
  @Min(0)
  costPrice: number;

  @ApiProperty({ example: 15.99 })
  @Min(0)
  sellingPrice: number;

  @ApiProperty({ example: 20.00 })
  @Min(0)
  mrp: number;

  @ApiProperty({ example: '2026-12-31' })
  @IsString()
  @IsNotEmpty()
  expiryDate: string;

  @ApiProperty({ required: false, example: '2024-01-01' })
  @IsOptional()
  @IsString()
  manufacturingDate?: string;

  @ApiProperty({ enum: InventoryStrategy, default: InventoryStrategy.FIFO, required: false })
  @IsOptional()
  @IsEnum(InventoryStrategy)
  strategy?: InventoryStrategy;
}
