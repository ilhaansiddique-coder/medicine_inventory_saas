import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, MaxLength, IsOptional } from 'class-validator';

export class UpdateTranslationDto {
  @ApiProperty({ example: 'Updated welcome message', description: 'New translation value' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  value: string;

  @ApiProperty({ required: false, description: 'Optional description update' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
