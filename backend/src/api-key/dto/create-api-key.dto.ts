import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsArray, IsOptional, IsDateString, IsInt, Min } from 'class-validator';

export class CreateApiKeyDto {
  @ApiProperty({ example: 'Production API Key' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ example: ['read', 'write'], description: 'Array of scope strings' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scopes?: string[];

  @ApiPropertyOptional({ example: '2025-12-31T23:59:59Z', description: 'Expiration date in ISO format' })
  @IsOptional()
  @IsString()
  expiresAt?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  isActive?: boolean = true;
}

export class UpdateApiKeyDto {
  @ApiPropertyOptional({ example: 'Updated Key Name' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: ['read'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scopes?: string[];

  @ApiPropertyOptional({ example: '2025-12-31T23:59:59Z' })
  @IsOptional()
  @IsString()
  expiresAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  isActive?: boolean;
}
