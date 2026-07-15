import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsUrl, IsArray, IsEnum, IsOptional } from 'class-validator';

export enum WebhookEvent {
  SALE_CREATED = 'SALE_CREATED',
  SALE_UPDATED = 'SALE_UPDATED',
  PURCHASE_CREATED = 'PURCHASE_CREATED',
  PURCHASE_UPDATED = 'PURCHASE_UPDATED',
  INVENTORY_LOW = 'INVENTORY_LOW',
  STOCK_TRANSFERRED = 'STOCK_TRANSFERRED',
  EXPIRY_ALERT = 'EXPIRY_ALERT',
  INVOICE_PAID = 'INVOICE_PAID',
  PAYMENT_RECEIVED = 'PAYMENT_RECEIVED',
  CUSTOMER_CREATED = 'CUSTOMER_CREATED',
  SUPPLIER_CREATED = 'SUPPLIER_CREATED',
  USER_INVITED = 'USER_INVITED',
  SUBSCRIPTION_CHANGED = 'SUBSCRIPTION_CHANGED',
  BACKUP_COMPLETED = 'BACKUP_COMPLETED',
}

export class CreateWebhookDto {
  @ApiProperty({ example: 'Order Created Webhook' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'https://example.com/webhooks/orders' })
  @IsString()
  @IsNotEmpty()
  @IsUrl({ require_tld: false })
  url: string;

  @ApiPropertyOptional({ example: 'whsec_mysecret123' })
  @IsOptional()
  @IsString()
  secret?: string;

  @ApiProperty({ enum: WebhookEvent, isArray: true, example: [WebhookEvent.SALE_CREATED, WebhookEvent.SALE_UPDATED] })
  @IsArray()
  @IsEnum(WebhookEvent, { each: true })
  @IsNotEmpty()
  events: WebhookEvent[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  isActive?: boolean = true;
}
