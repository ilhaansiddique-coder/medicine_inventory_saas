import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsDecimal,
  Min,
  IsDateString,
} from 'class-validator';
import { Type } from 'class-transformer';

export class AddStockDto {
  @ApiProperty({ description: 'Medicine ID' })
  @IsString()
  @IsNotEmpty()
  medicineId: string;

  @ApiProperty({ description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId: string;

  @ApiProperty({ example: 'BATCH-2026-001' })
  @IsString()
  @IsNotEmpty()
  batchNumber: string;

  @ApiProperty({ example: 100, description: 'Quantity to add' })
  @IsDecimal({ decimal_digits: '0,3' })
  @Min(0)
  @Type(() => Number)
  quantity: number;

  @ApiProperty({ example: 5.50, description: 'Cost price per unit' })
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  costPrice: number;

  @ApiPropertyOptional({ example: 12.99, description: 'Selling price' })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  sellingPrice?: number;

  @ApiPropertyOptional({ example: 15.00 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  mrp?: number;

  @ApiProperty({ example: '2027-12-31', description: 'Expiry date of the batch' })
  @IsDateString()
  @IsNotEmpty()
  expiryDate: string;

  @ApiPropertyOptional({ example: '2026-01-15', description: 'Manufacturing date' })
  @IsOptional()
  @IsDateString()
  manufacturingDate?: string;

  @ApiPropertyOptional({ description: 'Storage location within warehouse (aisle/shelf)' })
  @IsOptional()
  @IsString()
  location?: string;
}
