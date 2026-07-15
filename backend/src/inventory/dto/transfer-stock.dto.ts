import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsDecimal, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class TransferStockDto {
  @ApiProperty({ description: 'Medicine ID to transfer' })
  @IsString()
  @IsNotEmpty()
  medicineId: string;

  @ApiProperty({ description: 'Source warehouse ID' })
  @IsString()
  @IsNotEmpty()
  fromWarehouseId: string;

  @ApiProperty({ description: 'Destination warehouse ID' })
  @IsString()
  @IsNotEmpty()
  toWarehouseId: string;

  @ApiPropertyOptional({ description: 'Batch number to transfer from' })
  @IsOptional()
  @IsString()
  batchNumber?: string;

  @ApiProperty({ example: 50, description: 'Quantity to transfer' })
  @IsDecimal({ decimal_digits: '0,3' })
  @Min(0)
  @Type(() => Number)
  quantity: number;

  @ApiPropertyOptional({ description: 'Notes about the transfer' })
  @IsOptional()
  @IsString()
  notes?: string;
}
