import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Res,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { Response } from 'express';
import { CustomerService } from './customer.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';

@ApiTags('Customers')
@Controller('v1/customers')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Post()
  @Permissions('customer:create')
  @ApiOperation({ summary: 'Create a new customer' })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateCustomerDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.customerService.create(dto, tenantId);
    return { data, message: 'Customer created successfully' };
  }

  @Get()
  @Permissions('customer:read')
  @ApiOperation({ summary: 'List all customers with pagination and search' })
  async findAll(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() query: CustomerQueryDto,
  ) {
    return this.customerService.findAll(tenantId, query);
  }

  @Get('search')
  @Permissions('customer:read')
  @ApiOperation({ summary: 'Quick search customers by name, phone, or email' })
  @ApiQuery({ name: 'q', required: true, description: 'Search query' })
  async search(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('q') q: string,
  ) {
    const data = await this.customerService.searchCustomers(q, tenantId);
    return { data, message: 'Search results retrieved' };
  }

  @Get('top')
  @Permissions('customer:read')
  @ApiOperation({ summary: 'Get top customers by total spent' })
  @ApiQuery({ name: 'limit', required: false, description: 'Number of top customers', example: 10 })
  async getTopCustomers(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    const data = await this.customerService.getTopCustomers(tenantId, limit || 10);
    return { data, message: 'Top customers retrieved' };
  }

  @Post('import')
  @Permissions('customer:create')
  @ApiOperation({ summary: 'Bulk import customers from CSV/JSON data' })
  @HttpCode(HttpStatus.CREATED)
  async importCustomers(
    @Body() data: CreateCustomerDto[],
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const result = await this.customerService.importCustomers(data, tenantId);
    return { data: result, message: 'Customers imported' };
  }

  @Get('export')
  @Permissions('customer:read')
  @ApiOperation({ summary: 'Export customers to CSV format' })
  async exportCustomers(
    @CurrentTenant('tenantId') tenantId: string,
    @Res() res: Response,
  ) {
    const csv = await this.customerService.exportCustomers(tenantId);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="customers-${Date.now()}.csv"`,
    );
    res.send(csv);
  }

  @Get(':id')
  @Permissions('customer:read')
  @ApiOperation({ summary: 'Get customer by ID with purchase history' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  async findOne(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.customerService.findById(id, tenantId);
    return { data, message: 'Customer retrieved' };
  }

  @Put(':id')
  @Permissions('customer:update')
  @ApiOperation({ summary: 'Update customer details' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.customerService.update(id, dto, tenantId);
    return { data, message: 'Customer updated successfully' };
  }

  @Delete(':id')
  @Permissions('customer:delete')
  @ApiOperation({ summary: 'Soft delete a customer' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  @HttpCode(HttpStatus.OK)
  async delete(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.customerService.delete(id, tenantId);
    return { data, message: 'Customer deactivated' };
  }

  @Get(':id/stats')
  @Permissions('customer:read')
  @ApiOperation({ summary: 'Get customer statistics' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  async getStats(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.customerService.getCustomerStats(id, tenantId);
    return { data, message: 'Customer stats retrieved' };
  }

  @Get(':id/purchases')
  @Permissions('customer:read')
  @ApiOperation({ summary: 'Get purchase history for a customer' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getPurchases(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
    @Query('page', new ParseIntPipe({ optional: true })) page?: number,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    return this.customerService.getCustomerPurchases(
      id,
      tenantId,
      page || 1,
      limit || 20,
    );
  }
}
