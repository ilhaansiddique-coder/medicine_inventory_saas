import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsObject } from 'class-validator';

export class SetSettingDto {
  @ApiProperty({ example: 'company_name' })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({ type: Object })
  @IsNotEmpty()
  value: any;
}

export class BulkSettingsDto {
  @ApiProperty({ type: Object, example: { company_name: 'My Pharmacy', timezone: 'UTC' } })
  @IsObject()
  @IsNotEmpty()
  settings: Record<string, any>;
}
