import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiParam, ApiQuery } from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types';
import {
  CreateSaleDto,
  UpdateSaleDto,
  AddPaymentDto,
  SaleQueryDto,
  SalesReportQueryDto,
  ReturnItemsDto,
  CancelSaleDto,
} from './dto';

@ApiTags('Sales')
@Controller('v1/sales')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Get()
  @Permissions('sale:read')
  @ApiOperation({
    summary: 'List sales (paginated, filterable by date, status, branch, customer, paymentMethod)',
  })
  async findAll(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() query: SaleQueryDto,
  ) {
    return this.salesService.findAll(tenantId, query);
  }

  @Get('stats')
  @Permissions('sale:read')
  @ApiOperation({ summary: 'Get quick stats (today, this month, top items)' })
  async getStats(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.salesService.getStats(tenantId);
    return { data, message: 'Sales stats retrieved' };
  }

  @Get('report')
  @Permissions('sale:read')
  @ApiOperation({ summary: 'Generate detailed sales report' })
  async getReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() query: SalesReportQueryDto,
  ) {
    const now = new Date();
    const startDate =
      query.startDate || new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const endDate = query.endDate || now.toISOString();

    const data = await this.salesService.getSalesReport(
      startDate,
      endDate,
      tenantId,
      query.branchId,
      query.groupBy,
    );
    return { data, message: 'Sales report generated' };
  }

  @Get('daily')
  @Permissions('sale:read')
  @ApiOperation({ summary: 'Get daily sales summary' })
  @ApiQuery({ name: 'date', required: false, description: 'Date (ISO format)' })
  async getDaily(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('date') date?: string,
  ) {
    const data = await this.salesService.getDailySales(tenantId, date);
    return { data, message: 'Daily sales retrieved' };
  }

  @Get('pending-payments')
  @Permissions('sale:read')
  @ApiOperation({ summary: 'Get invoices with outstanding balances' })
  async getPendingPayments(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.salesService.getPendingPayments(tenantId);
    return { data, message: 'Pending payments retrieved' };
  }

  @Get('customer/:customerId')
  @Permissions('sale:read')
  @ApiOperation({ summary: 'Get customer purchase history' })
  @ApiParam({ name: 'customerId', description: 'Customer ID' })
  async getByCustomer(
    @Param('customerId') customerId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.salesService.getSalesByCustomer(customerId, tenantId);
    return { data, message: 'Customer sales history retrieved' };
  }

  @Get('branch/:branchId')
  @Permissions('sale:read')
  @ApiOperation({ summary: 'Get branch sales' })
  @ApiParam({ name: 'branchId', description: 'Branch ID' })
  async getByBranch(
    @Param('branchId') branchId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.salesService.getSalesByBranch(branchId, tenantId);
    return { data, message: 'Branch sales retrieved' };
  }

  @Get(':id')
  @Permissions('sale:read')
  @ApiOperation({ summary: 'Get single sale with items, customer, branch, payments' })
  @ApiParam({ name: 'id', description: 'Sale ID' })
  async findOne(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.salesService.findById(id, tenantId);
    return { data, message: 'Sale retrieved' };
  }

  @Post()
  @Permissions('sale:create')
  @ApiOperation({ summary: 'Create a new sale (POS transaction)' })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateSaleDto,
    @CurrentTenant('tenantId') tenantId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.salesService.create(dto, tenantId, user.id);
    return { data, message: 'Sale completed successfully' };
  }

  @Patch(':id')
  @Permissions('sale:update')
  @ApiOperation({ summary: 'Update sale notes (non-finalized only)' })
  @ApiParam({ name: 'id', description: 'Sale ID' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateSaleDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.salesService.update(id, dto, tenantId);
    return { data, message: 'Sale updated' };
  }

  @Post(':id/cancel')
  @Permissions('sale:update')
  @ApiOperation({ summary: 'Void/cancel a sale and restore inventory' })
  @ApiParam({ name: 'id', description: 'Sale ID' })
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('id') id: string,
    @Body() dto: CancelSaleDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.salesService.cancel(id, dto, tenantId);
    return { data, message: 'Sale cancelled and inventory restored' };
  }

  @Post(':id/payment')
  @Permissions('sale:update')
  @ApiOperation({ summary: 'Record payment against a sale' })
  @ApiParam({ name: 'id', description: 'Sale ID' })
  @HttpCode(HttpStatus.OK)
  async recordPayment(
    @Param('id') id: string,
    @Body() dto: AddPaymentDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.salesService.recordPayment(id, dto, tenantId);
    return { data, message: 'Payment recorded successfully' };
  }

  @Post('return')
  @Permissions('sale:update')
  @ApiOperation({ summary: 'Process return and restore inventory' })
  @HttpCode(HttpStatus.OK)
  async processReturn(
    @Body() dto: ReturnItemsDto,
    @CurrentTenant('tenantId') tenantId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const data = await this.salesService.processReturn(dto, tenantId, user.id);
    return { data, message: 'Return processed and inventory restored' };
  }
}
