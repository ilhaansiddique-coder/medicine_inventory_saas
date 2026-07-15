import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  IsBoolean,
  IsDecimal,
  Min,
  IsEnum,
  IsObject,
  IsArray,
  IsDateString,
} from 'class-validator';
import { UnitOfMeasure } from '@prisma/client';
import { Type } from 'class-transformer';

export class CreateMedicineDto {
  @ApiProperty({ example: 'Paracetamol 500mg' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({ example: 'Acetaminophen' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  genericName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'MedicineCategory ID' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Manufacturer ID' })
  @IsOptional()
  @IsString()
  manufacturerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  barcode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  qrCode?: string;

  @ApiPropertyOptional({ example: '30049099' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  hsCode?: string;

  @ApiPropertyOptional({ enum: UnitOfMeasure, example: UnitOfMeasure.TABLET })
  @IsOptional()
  @IsEnum(UnitOfMeasure)
  unitOfMeasure?: UnitOfMeasure;

  @ApiPropertyOptional({ example: 10.5 })
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  packageSize?: number;

  @ApiPropertyOptional({ example: 'Tablet' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dosageForm?: string;

  @ApiPropertyOptional({ example: '500mg' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  strength?: string;

  @ApiPropertyOptional({ example: 'mg' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  strengthUnit?: string;

  @ApiPropertyOptional({ description: 'Medicine composition as JSON object' })
  @IsOptional()
  @IsObject()
  composition?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Side effects as JSON array/object' })
  @IsOptional()
  @IsObject()
  sideEffects?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Contraindications as JSON' })
  @IsOptional()
  @IsObject()
  contraindications?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'Store in a cool, dry place' })
  @IsOptional()
  @IsString()
  storageInstructions?: string;

  @ApiPropertyOptional({ example: 15 })
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  storageTemperatureMin?: number;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  storageTemperatureMax?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requiresRefrigeration?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isControlledSubstance?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrescriptionRequired?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: 5.50 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  costPrice?: number;

  @ApiPropertyOptional({ example: 12.99 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  sellingPrice?: number;

  @ApiPropertyOptional({ example: 10.50 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  wholesalePrice?: number;

  @ApiPropertyOptional({ example: 15.00 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  mrp?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  reorderLevel?: number;

  @ApiPropertyOptional({ example: 50 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  reorderQuantity?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  minStockLevel?: number;

  @ApiPropertyOptional({ example: 200 })
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  maxStockLevel?: number;

  @ApiPropertyOptional({ description: 'Array of image URLs' })
  @IsOptional()
  @IsArray()
  images?: string[];

  @ApiPropertyOptional({ description: 'Additional metadata as JSON' })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
