import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  ValidateNested,
  IsDateString,
  Min,
  IsNumber,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ReceiveOrderItemDto {
  @ApiProperty({ description: 'Purchase line item ID' })
  @IsString()
  @IsNotEmpty()
  purchaseItemId: string;

  @ApiProperty({ description: 'Quantity actually received' })
  @IsNumber()
  @Min(0.001)
  receivedQuantity: number;

  @ApiProperty({ description: 'Batch number for received items' })
  @IsString()
  @IsNotEmpty()
  batchNumber: string;

  @ApiPropertyOptional({ description: 'Manufacturing date of received batch' })
  @IsOptional()
  @IsDateString()
  manufacturingDate?: string;

  @ApiPropertyOptional({ description: 'Expiry date of received batch' })
  @IsOptional()
  @IsDateString()
  expiryDate?: string;
}

export class ReceiveOrderDto {
  @ApiProperty({ description: 'Items being received', type: [ReceiveOrderItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveOrderItemDto)
  items: ReceiveOrderItemDto[];
}
