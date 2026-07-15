import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam, ApiQuery } from '@nestjs/swagger';
import { WebhookService } from './webhook.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { CreateWebhookDto } from './dto/create-webhook.dto';
import { UpdateWebhookDto } from './dto/update-webhook.dto';
import { WebhookQueryDto } from './dto/webhook-query.dto';

@ApiTags('Webhooks')
@Controller('v1/webhooks')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class WebhookController {
  constructor(private readonly webhookService: WebhookService) {}

  @Get()
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'List all webhooks for tenant' })
  async findAll(
    @Query() query: WebhookQueryDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    return this.webhookService.findAll(tenantId, query.page, query.limit);
  }

  @Get(':id')
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'Get webhook by ID' })
  @ApiParam({ name: 'id' })
  async findOne(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.webhookService.findById(id, tenantId);
    return { data, message: 'Webhook retrieved' };
  }

  @Post()
  @Permissions('webhook:create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a webhook subscription' })
  async create(
    @Body() dto: CreateWebhookDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.webhookService.create(dto, tenantId);
    return { data, message: 'Webhook created' };
  }

  @Put(':id')
  @Permissions('webhook:update')
  @ApiOperation({ summary: 'Update a webhook' })
  @ApiParam({ name: 'id' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateWebhookDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.webhookService.update(id, dto, tenantId);
    return { data, message: 'Webhook updated' };
  }

  @Delete(':id')
  @Permissions('webhook:delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a webhook' })
  @ApiParam({ name: 'id' })
  async remove(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.webhookService.delete(id, tenantId);
    return { message: 'Webhook deleted' };
  }

  @Get(':id/deliveries')
  @Permissions('webhook:read')
  @ApiOperation({ summary: 'Get webhook delivery history' })
  @ApiParam({ name: 'id' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getDeliveries(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.webhookService.getDeliveries(
      id,
      tenantId,
      Number(page) || 1,
      Number(limit) || 20,
    );
  }

  @Post(':id/deliveries/:deliveryId/retry')
  @Permissions('webhook:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retry a failed webhook delivery' })
  @ApiParam({ name: 'id' })
  @ApiParam({ name: 'deliveryId' })
  async retryDelivery(
    @Param('id') id: string,
    @Param('deliveryId') deliveryId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.webhookService.retryDelivery(id, deliveryId, tenantId);
    return { data, message: 'Delivery retry initiated' };
  }
}
