import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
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
import { MedicineService } from './medicine.service';
import { CreateMedicineDto } from './dto/create-medicine.dto';
import { UpdateMedicineDto } from './dto/update-medicine.dto';
import { MedicineQueryDto } from './dto/medicine-query.dto';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';

@ApiTags('Medicines')
@Controller('v1/medicines')
@ApiBearerAuth()
export class MedicineController {
  constructor(private readonly medicineService: MedicineService) {}

  @Get()
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'List all medicines with pagination, search, and filters' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiQuery({ name: 'manufacturerId', required: false })
  @ApiQuery({ name: 'dosageForm', required: false })
  @ApiQuery({ name: 'strength', required: false })
  @ApiQuery({ name: 'isActive', required: false, type: Boolean })
  @ApiQuery({ name: 'sortBy', required: false })
  @ApiQuery({ name: 'sortOrder', required: false, enum: ['asc', 'desc'] })
  async findAll(
    @Query() query: MedicineQueryDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    return await this.medicineService.findAll(query, tenantId);
  }

  @Get('search')
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'Intelligent search across name, genericName, manufacturer, category' })
  @ApiQuery({ name: 'q', required: true, description: 'Search query' })
  async search(
    @Query('q') q: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.searchMedicines(q, tenantId);
    return { data, message: 'Search results retrieved' };
  }

  @Get('categories')
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'Get distinct medicine categories with counts' })
  async getCategories(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.medicineService.getCategories(tenantId);
    return { data, message: 'Categories retrieved' };
  }

  @Get('stats')
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'Get medicine statistics' })
  async getStats(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.medicineService.getStats(tenantId);
    return { data, message: 'Statistics retrieved' };
  }

  @Get('duplicates')
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'Detect potential duplicate medicines within tenant' })
  async getDuplicates(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.medicineService.findDuplicates(tenantId);
    return { data, message: 'Duplicate detection completed' };
  }

  @Get('barcode/:barcode')
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'Find medicine by barcode' })
  @ApiParam({ name: 'barcode' })
  async findByBarcode(
    @Param('barcode') barcode: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.findByBarcode(barcode, tenantId);
    return { data, message: 'Medicine found' };
  }

  @Get(':id')
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'Get medicine by ID with alternatives and inventory summary' })
  @ApiParam({ name: 'id' })
  async findOne(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.findById(id, tenantId);
    return { data, message: 'Medicine retrieved' };
  }

  @Post()
  @Permissions('medicine:create')
  @ApiOperation({ summary: 'Create a new medicine' })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateMedicineDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.create(dto, tenantId);
    return { data, message: 'Medicine created successfully' };
  }

  @Patch(':id')
  @Permissions('medicine:update')
  @ApiOperation({ summary: 'Update medicine (partial)' })
  @ApiParam({ name: 'id' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateMedicineDto,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.update(id, dto, tenantId);
    return { data, message: 'Medicine updated successfully' };
  }

  @Delete(':id')
  @Permissions('medicine:delete')
  @ApiOperation({ summary: 'Soft delete a medicine' })
  @ApiParam({ name: 'id' })
  @HttpCode(HttpStatus.OK)
  async remove(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.medicineService.delete(id, tenantId);
    return { message: 'Medicine deleted successfully' };
  }

  @Post('bulk')
  @Permissions('medicine:create')
  @ApiOperation({ summary: 'Bulk create multiple medicines' })
  @HttpCode(HttpStatus.CREATED)
  async bulkCreate(
    @Body() medicines: CreateMedicineDto[],
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.bulkCreate(medicines, tenantId);
    return { data, message: `Created ${data.totalCreated} of ${data.totalSubmitted} medicines` };
  }

  @Get(':id/alternatives')
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'Get alternatives for a medicine' })
  @ApiParam({ name: 'id' })
  async getAlternatives(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.findAlternatives(id, tenantId);
    return { data, message: 'Alternatives retrieved' };
  }

  @Post(':id/alternatives')
  @Permissions('medicine:update')
  @ApiOperation({ summary: 'Add an alternative medicine' })
  @ApiParam({ name: 'id' })
  async addAlternative(
    @Param('id') id: string,
    @Body() body: { alternativeMedicineId: string; relationshipType?: string; notes?: string },
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.addAlternative(
      id,
      body.alternativeMedicineId,
      body.relationshipType ?? 'SUBSTITUTE',
      body.notes,
      tenantId,
    );
    return { data, message: 'Alternative added successfully' };
  }

  @Delete(':id/alternatives/:altId')
  @Permissions('medicine:update')
  @ApiOperation({ summary: 'Remove an alternative relationship' })
  @ApiParam({ name: 'id' })
  @ApiParam({ name: 'altId' })
  async removeAlternative(
    @Param('id') id: string,
    @Param('altId') altId: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    await this.medicineService.removeAlternative(id, altId, tenantId);
    return { message: 'Alternative removed successfully' };
  }

  @Get(':id/suggested-alternatives')
  @Permissions('medicine:read')
  @ApiOperation({ summary: 'Get AI-suggested alternatives based on similarity scoring' })
  @ApiParam({ name: 'id' })
  async suggestedAlternatives(
    @Param('id') id: string,
    @CurrentTenant('tenantId') tenantId: string,
  ) {
    const data = await this.medicineService.suggestAlternatives(id, tenantId);
    return { data, message: 'Suggested alternatives retrieved' };
  }
}
