import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ required: false, example: 'eyJhbGciOiJIUzI1NiIs...' })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}
