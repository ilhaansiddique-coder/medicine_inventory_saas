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
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { SupplierService } from './supplier.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { SupplierQueryDto } from './dto/supplier-query.dto';
import { CreateSupplierContactDto } from './dto/create-supplier-contact.dto';
import { UpdateSupplierContactDto } from './dto/update-supplier-contact.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';

@ApiTags('Suppliers')
@Controller('v1/suppliers')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class SupplierController {
  constructor(private readonly supplierService: SupplierService) {}

  @Post()
  @Permissions('supplier:create')
  @ApiOperation({ summary: 'Create a new supplier' })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateSupplierDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.supplierService.create(dto, tenantId);
    return { data, message: 'Supplier created successfully' };
  }

  @Get()
  @Permissions('supplier:read')
  @ApiOperation({ summary: 'List all suppliers with pagination and search' })
  async findAll(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() query: SupplierQueryDto,
  ) {
    return this.supplierService.findAll(tenantId, query);
  }

  @Get('active')
  @Permissions('supplier:read')
  @ApiOperation({ summary: 'Get list of active suppliers' })
  async getActiveSuppliers(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.supplierService.getActiveSuppliers(tenantId);
    return { data, message: 'Active suppliers retrieved' };
  }

  @Post('import')
  @Permissions('supplier:create')
  @ApiOperation({ summary: 'Bulk import suppliers from CSV/JSON data' })
  @HttpCode(HttpStatus.CREATED)
  async importSuppliers(
    @Body() data: CreateSupplierDto[],
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const result = await this.supplierService.importSuppliers(data, tenantId);
    return { data: result, message: 'Suppliers imported' };
  }

  @Get(':id')
  @Permissions('supplier:read')
  @ApiOperation({ summary: 'Get supplier by ID with purchase history summary' })
  @ApiParam({ name: 'id', description: 'Supplier ID' })
  async findOne(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.supplierService.findById(id, tenantId);
    return { data, message: 'Supplier retrieved' };
  }

  @Put(':id')
  @Permissions('supplier:update')
  @ApiOperation({ summary: 'Update supplier details' })
  @ApiParam({ name: 'id', description: 'Supplier ID' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.supplierService.update(id, dto, tenantId);
    return { data, message: 'Supplier updated successfully' };
  }

  @Delete(':id')
  @Permissions('supplier:delete')
  @ApiOperation({ summary: 'Soft delete a supplier' })
  @ApiParam({ name: 'id', description: 'Supplier ID' })
  @HttpCode(HttpStatus.OK)
  async delete(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.supplierService.delete(id, tenantId);
    return { data, message: 'Supplier deactivated' };
  }

  @Get(':id/stats')
  @Permissions('supplier:read')
  @ApiOperation({ summary: 'Get supplier statistics (purchases, pending, value)' })
  @ApiParam({ name: 'id', description: 'Supplier ID' })
  async getStats(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.supplierService.getSupplierStats(id, tenantId);
    return { data, message: 'Supplier stats retrieved' };
  }

  @Get(':id/purchases')
  @Permissions('supplier:read')
  @ApiOperation({ summary: 'Get purchase history for a supplier' })
  @ApiParam({ name: 'id', description: 'Supplier ID' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getPurchases(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
    @Query('page', new ParseIntPipe({ optional: true })) page?: number,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    return this.supplierService.getSupplierPurchases(
      id,
      tenantId,
      page || 1,
      limit || 20,
    );
  }

  @Get(':id/contacts')
  @Permissions('supplier:read')
  @ApiOperation({ summary: 'List contacts for a supplier' })
  @ApiParam({ name: 'id', description: 'Supplier ID' })
  async getContacts(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const supplier = await this.supplierService.findById(id, tenantId);
    return { data: supplier.contacts ?? [], message: 'Contacts retrieved' };
  }

  @Post(':id/contacts')
  @Permissions('supplier:create')
  @ApiOperation({ summary: 'Add a contact person to a supplier' })
  @ApiParam({ name: 'id', description: 'Supplier ID' })
  @HttpCode(HttpStatus.CREATED)
  async addContact(
    @Param('id') id: string,
    @Body() dto: CreateSupplierContactDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.supplierService.addContact(id, dto, tenantId);
    return { data, message: 'Contact added successfully' };
  }

  @Put(':supplierId/contacts/:contactId')
  @Permissions('supplier:update')
  @ApiOperation({ summary: 'Update a supplier contact' })
  @ApiParam({ name: 'supplierId', description: 'Supplier ID' })
  @ApiParam({ name: 'contactId', description: 'Contact ID' })
  async updateContact(
    @Param('supplierId') supplierId: string,
    @Param('contactId') contactId: string,
    @Body() dto: UpdateSupplierContactDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.supplierService.updateContact(
      supplierId,
      contactId,
      dto,
      tenantId,
    );
    return { data, message: 'Contact updated successfully' };
  }

  @Delete(':supplierId/contacts/:contactId')
  @Permissions('supplier:delete')
  @ApiOperation({ summary: 'Delete a supplier contact' })
  @ApiParam({ name: 'supplierId', description: 'Supplier ID' })
  @ApiParam({ name: 'contactId', description: 'Contact ID' })
  @HttpCode(HttpStatus.OK)
  async deleteContact(
    @Param('supplierId') supplierId: string,
    @Param('contactId') contactId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.supplierService.deleteContact(
      supplierId,
      contactId,
      tenantId,
    );
    return { data, message: 'Contact deleted' };
  }
}
