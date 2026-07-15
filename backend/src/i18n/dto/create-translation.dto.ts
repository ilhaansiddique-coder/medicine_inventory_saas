import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, MaxLength, IsOptional } from 'class-validator';

export class CreateTranslationDto {
  @ApiProperty({ example: 'app.welcome', description: 'Translation key (dot-notation)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  key: string;

  @ApiProperty({ example: 'common', description: 'Translation namespace / group' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  namespace: string;

  @ApiProperty({ example: 'en', description: 'Language code (ISO 639-1)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  language: string;

  @ApiProperty({ example: 'Welcome to Pharmacy System', description: 'Translated value' })
  @IsString()
  @IsNotEmpty()
  value: string;

  @ApiProperty({ required: false, example: 'Homepage welcome message' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
