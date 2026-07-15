import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsEnum, IsArray } from 'class-validator';
import { AuditAction } from '@prisma/client';

export class ExportAuditDto {
  @ApiProperty({ enum: ['csv', 'json', 'pdf'], default: 'csv' })
  @IsString()
  @IsEnum(['csv', 'json', 'pdf'])
  format: string;

  @ApiPropertyOptional({ enum: AuditAction, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(AuditAction, { each: true })
  actions?: AuditAction[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  entities?: string[];

  @ApiPropertyOptional({ example: '2024-01-01' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2024-12-31' })
  @IsOptional()
  @IsString()
  endDate?: string;
}
