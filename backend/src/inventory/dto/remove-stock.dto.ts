import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsDecimal, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class RemoveStockDto {
  @ApiProperty({ example: 10, description: 'Quantity to remove' })
  @IsDecimal({ decimal_digits: '0,3' })
  @Min(0)
  @Type(() => Number)
  quantity: number;

  @ApiPropertyOptional({ example: 'Expired', description: 'Reason for removal' })
  @IsOptional()
  @IsString()
  reason?: string;
}
