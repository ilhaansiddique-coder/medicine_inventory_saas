import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  ValidateNested,
  Min,
  IsNumber,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ReturnItemDto {
  @ApiProperty({ description: 'Sales line item ID being returned' })
  @IsString()
  @IsNotEmpty()
  salesItemId: string;

  @ApiProperty({ description: 'Quantity being returned' })
  @IsNumber()
  @Min(0.001)
  quantity: number;

  @ApiPropertyOptional({ description: 'Return reason' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ReturnItemsDto {
  @ApiProperty({ description: 'Original sale ID' })
  @IsString()
  @IsNotEmpty()
  saleId: string;

  @ApiProperty({ description: 'Items being returned', type: [ReturnItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items: ReturnItemDto[];

  @ApiPropertyOptional({ description: 'Overall return reason' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
