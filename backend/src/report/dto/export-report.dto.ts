import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsEnum, IsDateString } from 'class-validator';

export enum ExportFormat {
  CSV = 'csv',
  PDF = 'pdf',
}

export enum ExportReportType {
  SALES = 'sales',
  PURCHASE = 'purchase',
  INVENTORY = 'inventory',
  EXPIRY = 'expiry',
  PROFIT_LOSS = 'profit-loss',
  TAX = 'tax',
  CUSTOMER = 'customer',
  AUDIT = 'audit',
}

export class ExportReportDto {
  @ApiProperty({ enum: ExportReportType, example: 'sales' })
  @IsString()
  @IsEnum(ExportReportType)
  type: ExportReportType;

  @ApiProperty({ enum: ExportFormat, default: 'csv' })
  @IsOptional()
  @IsEnum(ExportFormat)
  format?: ExportFormat = ExportFormat.CSV;

  @ApiPropertyOptional({ description: 'Start date for data range' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date for data range' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Additional filters as JSON string' })
  @IsOptional()
  @IsString()
  filters?: string;
}
