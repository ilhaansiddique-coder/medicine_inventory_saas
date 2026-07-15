import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { ApiKeyService } from './api-key.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreateApiKeyDto, UpdateApiKeyDto } from './dto/create-api-key.dto';

@ApiTags('API Keys')
@Controller('v1/api-keys')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class ApiKeyController {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  @Get()
  @Permissions('api-key:read')
  @ApiOperation({ summary: 'List all API keys for current user' })
  async findAll(
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.apiKeyService.findAll(userId, tenantId);
    return { data };
  }

  @Post()
  @Permissions('api-key:create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new API key (raw key shown only once)' })
  async create(
    @Body() dto: CreateApiKeyDto,
    @CurrentUser('id') userId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.apiKeyService.create(dto, userId, tenantId);
    return {
      data,
      message: 'API key created. Store this key securely - it will not be shown again.',
    };
  }

  @Patch(':id')
  @Permissions('api-key:update')
  @ApiOperation({ summary: 'Update an API key' })
  @ApiParam({ name: 'id' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateApiKeyDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.apiKeyService.update(id, dto, tenantId);
    return { data, message: 'API key updated' };
  }

  @Post(':id/revoke')
  @Permissions('api-key:update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke an API key' })
  @ApiParam({ name: 'id' })
  async revoke(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.apiKeyService.revoke(id, tenantId);
    return { data, message: 'API key revoked' };
  }

  @Delete(':id')
  @Permissions('api-key:delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete an API key' })
  @ApiParam({ name: 'id' })
  async remove(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.apiKeyService.delete(id, tenantId);
    return { message: 'API key deleted' };
  }
}
