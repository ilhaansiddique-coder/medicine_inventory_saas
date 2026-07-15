import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateSaleDto {
  @ApiPropertyOptional({ description: 'Sale notes' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
