import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  MaxLength,
  IsBoolean,
  IsDecimal,
  Min,
  IsEnum,
  IsObject,
  IsArray,
} from 'class-validator';
import { UnitOfMeasure } from '@prisma/client';
import { Type } from 'class-transformer';

export class UpdateMedicineDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  genericName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  hsCode?: string;

  @ApiPropertyOptional({ enum: UnitOfMeasure })
  @IsOptional()
  @IsEnum(UnitOfMeasure)
  unitOfMeasure?: UnitOfMeasure;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  packageSize?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dosageForm?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  strength?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  strengthUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  composition?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  sideEffects?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  contraindications?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storageInstructions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  storageTemperatureMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  storageTemperatureMax?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresRefrigeration?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isControlledSubstance?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrescriptionRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  costPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  sellingPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  wholesalePrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,2' })
  @Type(() => Number)
  mrp?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  reorderLevel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  reorderQuantity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  minStockLevel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Min(0)
  @IsDecimal({ decimal_digits: '0,3' })
  @Type(() => Number)
  maxStockLevel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  images?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
