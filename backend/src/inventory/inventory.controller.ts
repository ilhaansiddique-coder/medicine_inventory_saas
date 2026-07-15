import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { AddStockDto } from './dto/add-stock.dto';
import { UpdateStockDto } from './dto/update-stock.dto';
import { RemoveStockDto } from './dto/remove-stock.dto';
import { TransferStockDto } from './dto/transfer-stock.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';

@ApiTags('Inventory')
@Controller('v1/inventory')
@ApiBearerAuth()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Paginated stock list with filters' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'medicineId', required: false })
  @ApiQuery({ name: 'warehouseId', required: false })
  @ApiQuery({ name: 'batchNumber', required: false })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'isExpired', required: false, type: Boolean })
  @ApiQuery({ name: 'isLowStock', required: false, type: Boolean })
  @ApiQuery({ name: 'expiryDays', required: false, type: Number })
  @ApiQuery({ name: 'sortBy', required: false })
  @ApiQuery({ name: 'sortOrder', required: false, enum: ['asc', 'desc'] })
  async getAllStocks(
    @Query() query: InventoryQueryDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    return await this.inventoryService.getAllStocks(query, tenantId);
  }

  @Get('summary')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Stock summary aggregated by medicine across warehouses' })
  @ApiQuery({ name: 'warehouseId', required: false })
  async getStockSummary(
    @Query('warehouseId') warehouseId: string | undefined,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.getStockSummary(
      warehouseId,
      tenantId,
    );
    return { data, message: 'Stock summary retrieved' };
  }

  @Get('low-stock')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Get all medicines below min stock level' })
  @ApiQuery({ name: 'warehouseId', required: false })
  async getLowStock(
    @Query('warehouseId') warehouseId: string | undefined,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.getLowStock(warehouseId, tenantId);
    return { data, message: 'Low stock items retrieved' };
  }

  @Get('expiring')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Get items expiring within N days' })
  @ApiQuery({ name: 'days', required: false, example: 30 })
  @ApiQuery({ name: 'warehouseId', required: false })
  async getExpiring(
    @Query('days') days: string | undefined,
    @Query('warehouseId') warehouseId: string | undefined,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const dayCount = Number(days) || 30;
    const data = await this.inventoryService.getExpiringStock(
      dayCount,
      warehouseId,
      tenantId,
    );
    return { data, message: 'Expiring items retrieved' };
  }

  @Get('expired')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Get already expired items with remaining quantity' })
  @ApiQuery({ name: 'warehouseId', required: false })
  async getExpired(
    @Query('warehouseId') warehouseId: string | undefined,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.getExpiredStock(
      warehouseId,
      tenantId,
    );
    return { data, message: 'Expired items retrieved' };
  }

  @Get('value')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Calculate total inventory value' })
  @ApiQuery({ name: 'warehouseId', required: false })
  async getStockValue(
    @Query('warehouseId') warehouseId: string | undefined,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.getStockValue(
      warehouseId,
      tenantId,
    );
    return { data, message: 'Inventory value calculated' };
  }

  @Get('movements')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Stock movement/transfer history' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getMovements(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.getStockMovements(
      { page, limit },
      tenantId,
    );
    return { data, message: 'Stock movements retrieved' };
  }

  @Get('batches/:batchNumber')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Get batch details with warehouse breakdown' })
  @ApiParam({ name: 'batchNumber' })
  async getBatchDetails(
    @Param('batchNumber') batchNumber: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.getBatchDetails(
      batchNumber,
      tenantId,
    );
    return { data, message: 'Batch details retrieved' };
  }

  @Get(':medicineId/warehouse/:warehouseId')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Detailed stock for a medicine in a specific warehouse' })
  @ApiParam({ name: 'medicineId' })
  @ApiParam({ name: 'warehouseId' })
  async getStock(
    @Param('medicineId') medicineId: string,
    @Param('warehouseId') warehouseId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.getStock(
      medicineId,
      warehouseId,
      tenantId,
    );
    return { data, message: 'Stock details retrieved' };
  }

  @Post()
  @Permissions('inventory:create')
  @ApiOperation({ summary: 'Add stock to inventory (creates batch + inventory record)' })
  @HttpCode(HttpStatus.CREATED)
  async addStock(
    @Body() dto: AddStockDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.addStock(dto, tenantId);
    return { data, message: 'Stock added successfully' };
  }

  @Patch(':id')
  @Permissions('inventory:update')
  @ApiOperation({ summary: 'Update stock details (prices, stock levels, location)' })
  @ApiParam({ name: 'id', description: 'Inventory record ID' })
  async updateStock(
    @Param('id') id: string,
    @Body() dto: UpdateStockDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.updateStock(id, dto, tenantId);
    return { data, message: 'Stock updated successfully' };
  }

  @Post('remove')
  @Permissions('inventory:update')
  @ApiOperation({ summary: 'Remove/reduce stock quantity with reason' })
  async removeStock(
    @Body() body: { inventoryId: string } & RemoveStockDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.removeStock(
      body.inventoryId,
      { quantity: body.quantity, reason: body.reason },
      tenantId,
    );
    return { data, message: data.isLowStock ? 'Stock removed - LOW STOCK ALERT' : 'Stock removed successfully' };
  }

  @Post('transfer')
  @Permissions('inventory:create')
  @ApiOperation({ summary: 'Transfer stock between warehouses' })
  @HttpCode(HttpStatus.CREATED)
  async transferStock(
    @Body() dto: TransferStockDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.transferStock(dto, tenantId);
    return { data, message: 'Stock transferred successfully' };
  }

  @Post('reserve')
  @Permissions('inventory:update')
  @ApiOperation({ summary: 'Reserve stock temporarily for an order or purpose' })
  async reserveStock(
    @Body()
    body: {
      medicineId: string;
      warehouseId: string;
      quantity: number;
      purpose: string;
    },
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.reserveStock(
      body.medicineId,
      body.warehouseId,
      body.quantity,
      body.purpose,
      tenantId,
    );
    return { data, message: 'Stock reserved successfully' };
  }

  @Post('check-availability')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Check if enough stock exists for a medicine in a warehouse' })
  async checkAvailability(
    @Body()
    body: {
      medicineId: string;
      warehouseId: string;
      quantity: number;
    },
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.inventoryService.checkStockAvailability(
      body.medicineId,
      body.warehouseId,
      body.quantity,
      tenantId,
    );
    return { data, message: data.isAvailable ? 'Stock available' : 'Insufficient stock' };
  }
}
