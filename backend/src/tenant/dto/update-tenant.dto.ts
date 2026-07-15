import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEmail,
  MaxLength,
  IsObject,
  IsBoolean,
} from 'class-validator';

export class UpdateTenantDto {
  @ApiProperty({ required: false, description: 'Tenant display name' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @ApiProperty({ required: false, description: 'Custom domain' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string;

  @ApiProperty({ required: false, description: 'Subdomain' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  subdomain?: string;

  @ApiProperty({ required: false, description: 'Logo URL' })
  @IsOptional()
  @IsString()
  logo?: string;

  @ApiProperty({ required: false, description: 'Favicon URL' })
  @IsOptional()
  @IsString()
  favicon?: string;

  @ApiProperty({ required: false, description: 'Contact email' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiProperty({ required: false, description: 'Contact phone' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @ApiProperty({
    required: false,
    description: 'Address as JSON object',
    example: { street: '123 Main St', city: 'New York', state: 'NY', zip: '10001', country: 'US' },
  })
  @IsOptional()
  @IsObject()
  address?: Record<string, any>;

  @ApiProperty({
    required: false,
    description: 'Additional settings (JSON object)',
    example: { timezone: 'America/New_York', currency: 'USD', dateFormat: 'MM/DD/YYYY' },
  })
  @IsOptional()
  @IsObject()
  settings?: Record<string, any>;

  @ApiProperty({ required: false, description: 'Additional metadata (JSON object)' })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;

  @ApiProperty({ required: false, description: 'Whether tenant is active' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
