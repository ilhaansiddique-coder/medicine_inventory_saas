import {
  Controller,
  Get,
  Post,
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
import { PurchaseService } from './purchase.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import {
  CreatePurchaseDto,
  UpdatePurchaseDto,
  ReceiveOrderDto,
  PurchaseQueryDto,
  CancelOrderDto,
} from './dto';

@ApiTags('Purchases')
@Controller('v1/purchases')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class PurchaseController {
  constructor(private readonly purchaseService: PurchaseService) {}

  @Get()
  @Permissions('purchase:read')
  @ApiOperation({ summary: 'List purchase orders (paginated, filterable)' })
  async findAll(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() query: PurchaseQueryDto,
  ) {
    return this.purchaseService.findAll(tenantId, query);
  }

  @Get('stats')
  @Permissions('purchase:read')
  @ApiOperation({ summary: 'Get purchase statistics' })
  @ApiQuery({ name: 'period', required: false, enum: ['week', 'month', 'quarter', 'year'] })
  async getStats(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('period') period?: string,
  ) {
    const data = await this.purchaseService.getPurchaseStats(tenantId, period);
    return { data, message: 'Purchase statistics retrieved' };
  }

  @Get('recommendations')
  @Permissions('purchase:read')
  @ApiOperation({ summary: 'Get AI-ready purchase recommendations' })
  async getRecommendations(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.purchaseService.generatePurchaseRecommendations(tenantId);
    return { data, message: 'Purchase recommendations generated' };
  }

  @Get('status/:status')
  @Permissions('purchase:read')
  @ApiOperation({ summary: 'Get orders by status' })
  @ApiParam({ name: 'status', description: 'Order status' })
  async getByStatus(
    @Param('status') status: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.purchaseService.getOrdersByStatus(status, tenantId);
    return { data, message: `Orders with status ${status} retrieved` };
  }

  @Get('supplier/:supplierId')
  @Permissions('purchase:read')
  @ApiOperation({ summary: 'Get orders by supplier' })
  async getBySupplier(
    @Param('supplierId') supplierId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.purchaseService.getOrdersBySupplier(supplierId, tenantId);
    return { data, message: 'Supplier orders retrieved' };
  }

  @Get('date-range')
  @Permissions('purchase:read')
  @ApiOperation({ summary: 'Get orders by date range' })
  @ApiQuery({ name: 'startDate', required: true })
  @ApiQuery({ name: 'endDate', required: true })
  async getByDateRange(
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.purchaseService.getOrdersByDateRange(startDate, endDate, tenantId);
    return { data, message: 'Date range orders retrieved' };
  }

  @Get(':id')
  @Permissions('purchase:read')
  @ApiOperation({ summary: 'Get purchase order by ID with line items' })
  @ApiParam({ name: 'id', description: 'Purchase order ID' })
  async findOne(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.purchaseService.findById(id, tenantId);
    return { data, message: 'Purchase order retrieved' };
  }

  @Get(':id/items')
  @Permissions('purchase:read')
  @ApiOperation({ summary: 'Get purchase order items' })
  @ApiParam({ name: 'id', description: 'Purchase order ID' })
  async getItems(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const purchase = await this.purchaseService.findById(id, tenantId);
    return { data: purchase.items, message: 'Purchase items retrieved' };
  }

  @Post()
  @Permissions('purchase:create')
  @ApiOperation({ summary: 'Create a new purchase order' })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreatePurchaseDto,
    @CurrentTenant('tenantId') tenantId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.purchaseService.create(dto, tenantId, user.id);
    return { data, message: 'Purchase order created successfully' };
  }

  @Patch(':id')
  @Permissions('purchase:update')
  @ApiOperation({ summary: 'Update a draft purchase order' })
  @ApiParam({ name: 'id', description: 'Purchase order ID' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.purchaseService.update(id, dto, tenantId);
    return { data, message: 'Purchase order updated' };
  }

  @Delete(':id')
  @Permissions('purchase:delete')
  @ApiOperation({ summary: 'Delete a draft purchase order (soft delete)' })
  @ApiParam({ name: 'id', description: 'Purchase order ID' })
  @HttpCode(HttpStatus.OK)
  async remove(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.purchaseService.delete(id, tenantId);
    return { data, message: data.message };
  }

  @Post(':id/submit')
  @Permissions('purchase:update')
  @ApiOperation({ summary: 'Submit a draft purchase order' })
  @ApiParam({ name: 'id', description: 'Purchase order ID' })
  @HttpCode(HttpStatus.OK)
  async submit(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.purchaseService.submitOrder(id, tenantId, user.id);
    return { data, message: 'Purchase order submitted successfully' };
  }

  @Post(':id/receive')
  @Permissions('purchase:update')
  @ApiOperation({ summary: 'Receive items against a purchase order' })
  @ApiParam({ name: 'id', description: 'Purchase order ID' })
  @HttpCode(HttpStatus.OK)
  async receive(
    @Param('id') id: string,
    @Body() dto: ReceiveOrderDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.purchaseService.receiveOrder(id, dto, tenantId);
    return { data, message: 'Order received successfully' };
  }

  @Post(':id/cancel')
  @Permissions('purchase:update')
  @ApiOperation({ summary: 'Cancel a purchase order' })
  @ApiParam({ name: 'id', description: 'Purchase order ID' })
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('id') id: string,
    @Body() dto: CancelOrderDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.purchaseService.cancelOrder(id, dto, tenantId);
    return { data, message: 'Purchase order cancelled' };
  }
}
