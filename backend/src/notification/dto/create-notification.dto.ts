import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsArray,
  IsObject,
  ValidateNested,
  IsUrl,
} from 'class-validator';
import { Type } from 'class-transformer';
import { NotificationType } from '@prisma/client';

export class CreateNotificationDto {
  @ApiProperty({ enum: NotificationType, example: NotificationType.SYSTEM })
  @IsEnum(NotificationType)
  @IsNotEmpty()
  type: NotificationType;

  @ApiProperty({ example: 'New Stock Alert' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'Paracetamol stock is below reorder level' })
  @IsString()
  @IsNotEmpty()
  message: string;

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  data?: Record<string, any>;

  @ApiPropertyOptional({ example: '/inventory/medicine-123' })
  @IsOptional()
  @IsString()
  @IsUrl()
  actionUrl?: string;

  @ApiPropertyOptional({ example: 'user-uuid-1' })
  @IsOptional()
  @IsString()
  userId?: string;
}

export class CreateBulkNotificationDto {
  @ApiProperty({ type: [CreateNotificationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateNotificationDto)
  notifications: CreateNotificationDto[];
}

export class SendToRoleDto {
  @ApiProperty({ example: 'admin' })
  @IsString()
  @IsNotEmpty()
  role: string;

  @ApiProperty()
  @ValidateNested()
  @Type(() => CreateNotificationDto)
  notification: CreateNotificationDto;
}

export class SendToAllDto {
  @ApiProperty()
  @ValidateNested()
  @Type(() => CreateNotificationDto)
  notification: CreateNotificationDto;
}
