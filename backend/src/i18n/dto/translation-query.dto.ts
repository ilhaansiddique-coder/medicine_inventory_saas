import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class TranslationQueryDto {
  @ApiProperty({ required: false, example: 'en', description: 'Language code (ISO 639-1)' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;

  @ApiProperty({ required: false, example: 'common', description: 'Namespace / group' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  namespace?: string;

  @ApiProperty({ required: false, example: 'app', description: 'Search term for translation key' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;

  @ApiProperty({ required: false, default: 1, description: 'Page number' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiProperty({ required: false, default: 50, description: 'Items per page' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 50;
}
