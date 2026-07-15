import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsUrl, IsArray, IsEnum, IsBoolean } from 'class-validator';
import { WebhookEvent } from './create-webhook.dto';

export class UpdateWebhookDto {
  @ApiPropertyOptional({ example: 'Updated Webhook Name' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'https://example.com/webhooks/v2' })
  @IsOptional()
  @IsString()
  url?: string;

  @ApiPropertyOptional({ example: 'whsec_newsecret456' })
  @IsOptional()
  @IsString()
  secret?: string;

  @ApiPropertyOptional({ enum: WebhookEvent, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(WebhookEvent, { each: true })
  events?: WebhookEvent[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
