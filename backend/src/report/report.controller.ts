import {
  Controller,
  Get,
  Query,
  UseGuards,
  Res,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { Response } from 'express';
import { ReportService } from './report.service';
import { SalesReportDto } from './dto/sales-report.dto';
import { InventoryReportDto } from './dto/inventory-report.dto';
import { PurchaseReportDto } from './dto/purchase-report.dto';
import { ProfitLossReportDto } from './dto/profit-loss-report.dto';
import { TaxReportDto } from './dto/tax-report.dto';
import { CustomerReportDto } from './dto/customer-report.dto';
import { AuditReportDto } from './dto/audit-report.dto';
import { ExportReportDto } from './dto/export-report.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';

@ApiTags('Reports')
@Controller('v1/reports')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  @Get('dashboard')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get dashboard summary stats (sales, inventory, expiry, active customers/suppliers)' })
  async getDashboard(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.reportService.getDashboardStats(tenantId);
    return { data, message: 'Dashboard stats retrieved' };
  }

  @Get('sales')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get detailed sales report with time range, grouping, and aggregations' })
  async getSalesReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() dto: SalesReportDto,
  ) {
    const data = await this.reportService.getSalesReport(dto, tenantId);
    return { data, message: 'Sales report retrieved' };
  }

  @Get('inventory')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get inventory status report with stock levels, values, and expiry analysis' })
  async getInventoryReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() dto: InventoryReportDto,
  ) {
    const data = await this.reportService.getInventoryReport(dto, tenantId);
    return { data, message: 'Inventory report retrieved' };
  }

  @Get('purchases')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get purchase analysis report with supplier and status breakdowns' })
  async getPurchaseReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() dto: PurchaseReportDto,
  ) {
    const data = await this.reportService.getPurchaseReport(dto, tenantId);
    return { data, message: 'Purchase report retrieved' };
  }

  @Get('profit-loss')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get profit & loss report with revenue vs cost analysis' })
  async getProfitLossReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() dto: ProfitLossReportDto,
  ) {
    const data = await this.reportService.getProfitLossReport(dto, tenantId);
    return { data, message: 'Profit & loss report retrieved' };
  }

  @Get('expiry')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get expiry forecast for medicines expiring within N days' })
  @ApiQuery({ name: 'days', required: false, description: 'Days threshold for expiry forecast', example: 90 })
  async getExpiryReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('days', new ParseIntPipe({ optional: true })) days?: number,
  ) {
    const data = await this.reportService.getExpiryReport(tenantId, days || 90);
    return { data, message: 'Expiry report retrieved' };
  }

  @Get('low-stock')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get low stock report with recommended purchase quantities' })
  async getLowStockReport(@CurrentTenant('tenantId') tenantId: string) {
    const data = await this.reportService.getLowStockReport(tenantId);
    return { data, message: 'Low stock report retrieved' };
  }

  @Get('tax')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get GST/tax liability report with output and input tax breakdown' })
  async getTaxReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() dto: TaxReportDto,
  ) {
    const data = await this.reportService.getTaxReport(dto, tenantId);
    return { data, message: 'Tax report retrieved' };
  }

  @Get('customers')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get customer analytics report with top customers by spend' })
  async getCustomerReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() dto: CustomerReportDto,
  ) {
    const data = await this.reportService.getCustomerReport(dto, tenantId);
    return { data, message: 'Customer report retrieved' };
  }

  @Get('audit')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get audit trail report with action, entity, and user filters' })
  async getAuditTrail(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() dto: AuditReportDto,
  ) {
    const data = await this.reportService.getAuditTrail(dto, tenantId);
    return { data, message: 'Audit trail retrieved' };
  }

  @Get('charts/sales')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get time-series sales chart data (revenue and order count by day)' })
  @ApiQuery({ name: 'period', required: false, enum: ['week', 'month', 'year'], example: 'month' })
  async getSalesChart(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('period') period?: string,
  ) {
    const data = await this.reportService.getSalesChart(tenantId, period || 'month');
    return { data, message: 'Sales chart data retrieved' };
  }

  @Get('charts/top-medicines')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get best-selling medicines by revenue' })
  @ApiQuery({ name: 'period', required: false, enum: ['week', 'month', 'year'], example: 'month' })
  @ApiQuery({ name: 'limit', required: false, example: 10 })
  async getTopMedicines(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('period') period?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    const data = await this.reportService.getTopMedicines(tenantId, period || 'month', limit || 10);
    return { data, message: 'Top medicines retrieved' };
  }

  @Get('charts/revenue-category')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Get category-wise revenue breakdown for charts' })
  @ApiQuery({ name: 'period', required: false, enum: ['week', 'month', 'year'], example: 'month' })
  async getRevenueByCategoryChart(
    @CurrentTenant('tenantId') tenantId: string,
    @Query('period') period?: string,
  ) {
    const data = await this.reportService.getRevenueByCategoryChart(tenantId, period || 'month');
    return { data, message: 'Revenue by category retrieved' };
  }

  @Get('export')
  @Permissions('report:read')
  @ApiOperation({ summary: 'Export report to CSV/PDF format' })
  async exportReport(
    @CurrentTenant('tenantId') tenantId: string,
    @Query() dto: ExportReportDto,
    @Res() res: Response,
  ) {
    const result = await this.reportService.exportReport(
      dto.type,
      dto.filters ? JSON.parse(dto.filters) : {},
      dto.format,
      tenantId,
    );

    if ('csv' in result) {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.send(result.csv);
    } else {
      res.json({
        data: result,
        message: 'Report export has been queued for processing',
      });
    }
  }
}
