import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { TenantService } from './tenant.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { TenantQueryDto } from './dto/tenant-query.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
@ApiTags('Tenants')
@Controller('v1/tenants')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  @Post()
  @Public()
  @ApiOperation({
    summary: 'Register a new tenant (public registration)',
    description:
      'Creates a new tenant, organization, branch, warehouse, default roles, and admin user in a single transaction.',
  })
  @ApiResponse({ status: 201, description: 'Tenant created successfully' })
  @ApiResponse({ status: 409, description: 'Tenant slug or email already exists' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateTenantDto) {
    const data = await this.tenantService.create(dto);
    return { data, message: 'Tenant registered successfully' };
  }

  @Get()
  @Permissions('tenant:read')
  @ApiOperation({ summary: 'List all tenants (super admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'isActive', required: false, type: Boolean })
  @ApiQuery({ name: 'planId', required: false, type: String })
  @ApiQuery({ name: 'sortBy', required: false, type: String })
  @ApiQuery({ name: 'sortOrder', required: false, type: String })
  async findAll(@Query() query: TenantQueryDto) {
    return this.tenantService.findAll(query);
  }

  @Get('current')
  @ApiOperation({ summary: 'Get current tenant info from context' })
  async getCurrent(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.tenantService.findById(tenantId);
    return { data, message: 'Current tenant retrieved' };
  }

  @Get('current/stats')
  @ApiOperation({ summary: 'Get current tenant statistics' })
  async getCurrentStats(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.tenantService.getTenantStats(tenantId);
    return { data, message: 'Tenant statistics retrieved' };
  }

  @Get('current/plan')
  @ApiOperation({ summary: 'Get current subscription plan' })
  async getCurrentPlan(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.tenantService.getCurrentPlan(tenantId);
    return { data, message: 'Subscription plan retrieved' };
  }

  @Get('current/languages')
  @ApiOperation({ summary: 'Get languages available for this tenant' })
  async getLanguages(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.tenantService.getLanguages(tenantId);
    return { data, message: 'Languages retrieved' };
  }

  @Patch('current')
  @Permissions('tenant:update')
  @ApiOperation({ summary: 'Update current tenant information' })
  async updateCurrent(
    @CurrentTenant('tenantId') tenantId: string,
    @Body() dto: UpdateTenantDto,
  ) {
    const data = await this.tenantService.update(tenantId, dto);
    return { data, message: 'Tenant updated successfully' };
  }

  @Post('current/deactivate')
  @Permissions('tenant:delete')
  @ApiOperation({ summary: 'Deactivate current tenant (soft delete)' })
  @HttpCode(HttpStatus.OK)
  async deactivateCurrent(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.tenantService.deactivate(tenantId);
    return { data, message: 'Tenant deactivated successfully' };
  }

  @Post(':id/reactivate')
  @Permissions('tenant:update')
  @ApiOperation({ summary: 'Reactivate a deactivated tenant' })
  @ApiParam({ name: 'id', description: 'Tenant ID' })
  @HttpCode(HttpStatus.OK)
  async reactivate(@Param('id') id: string) {
    const data = await this.tenantService.reactivate(id);
    return { data, message: 'Tenant reactivated successfully' };
  }

  @Get(':id')
  @Permissions('tenant:read')
  @ApiOperation({ summary: 'Get tenant by ID' })
  @ApiParam({ name: 'id', description: 'Tenant ID' })
  async findOne(@Param('id') id: string) {
    const data = await this.tenantService.findById(id);
    return { data, message: 'Tenant retrieved' };
  }

  @Get(':id/stats')
  @Permissions('tenant:read')
  @ApiOperation({ summary: 'Get tenant statistics by ID' })
  @ApiParam({ name: 'id', description: 'Tenant ID' })
  async getStats(@Param('id') id: string) {
    const data = await this.tenantService.getTenantStats(id);
    return { data, message: 'Tenant statistics retrieved' };
  }

  @Patch(':id')
  @Permissions('tenant:update')
  @ApiOperation({ summary: 'Update tenant by ID' })
  @ApiParam({ name: 'id', description: 'Tenant ID' })
  async update(@Param('id') id: string, @Body() dto: UpdateTenantDto) {
    const data = await this.tenantService.update(id, dto);
    return { data, message: 'Tenant updated successfully' };
  }

  @Post(':id/deactivate')
  @Permissions('tenant:delete')
  @ApiOperation({ summary: 'Deactivate tenant by ID (soft delete)' })
  @ApiParam({ name: 'id', description: 'Tenant ID' })
  @HttpCode(HttpStatus.OK)
  async deactivate(@Param('id') id: string) {
    const data = await this.tenantService.deactivate(id);
    return { data, message: 'Tenant deactivated successfully' };
  }

  @Post(':id/plan')
  @Permissions('tenant:update')
  @ApiOperation({ summary: 'Update tenant subscription plan' })
  @ApiParam({ name: 'id', description: 'Tenant ID' })
  async updatePlan(
    @Param('id') id: string,
    @Body('planId') planId: string,
  ) {
    const data = await this.tenantService.updatePlan(id, planId);
    return { data, message: 'Subscription plan updated' };
  }
}
