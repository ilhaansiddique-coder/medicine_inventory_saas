import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEmail,
  MaxLength,
  MinLength,
  Matches,
  IsInt,
  Min,
  IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTenantDto {
  @ApiProperty({ example: 'My Pharmacy', description: 'Tenant / organization name' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({
    example: 'my-pharmacy',
    description: 'Unique URL-friendly slug (lowercase, hyphens, no spaces)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase alphanumeric with optional hyphens',
  })
  slug: string;

  @ApiProperty({ required: false, example: 'mypharmacy.example.com' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string;

  @ApiProperty({ required: false, example: 'my-pharmacy' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'subdomain must be lowercase alphanumeric with optional hyphens',
  })
  subdomain?: string;

  @ApiProperty({ required: false, example: 'admin@mypharmacy.com' })
  @IsNotEmpty()
  @IsEmail()
  adminEmail: string;

  @ApiProperty({ required: false, example: 'SecureP@ssw0rd!' })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  adminPassword: string;

  @ApiProperty({ example: 'John' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  adminFirstName: string;

  @ApiProperty({ example: 'Doe' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  adminLastName: string;

  @ApiProperty({ required: false, description: 'Subscription plan ID to use', example: 'clx...' })
  @IsOptional()
  @IsString()
  planId?: string;

  @ApiProperty({ required: false, description: 'Override trial days (defaults to plan setting)', example: 14 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  trialDays?: number;

  @ApiProperty({
    required: false,
    description: 'Tenant settings (JSON object)',
    example: { timezone: 'UTC', currency: 'USD', dateFormat: 'MM/DD/YYYY' },
  })
  @IsOptional()
  @IsObject()
  settings?: Record<string, any>;
}
