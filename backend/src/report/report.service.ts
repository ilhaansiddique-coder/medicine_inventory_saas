import {
  Injectable,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/types';
import { SalesReportDto } from './dto/sales-report.dto';
import { InventoryReportDto } from './dto/inventory-report.dto';
import { PurchaseReportDto } from './dto/purchase-report.dto';
import { ProfitLossReportDto } from './dto/profit-loss-report.dto';
import { TaxReportDto } from './dto/tax-report.dto';
import { CustomerReportDto } from './dto/customer-report.dto';
import { AuditReportDto } from './dto/audit-report.dto';
import { ExportReportDto, ExportFormat } from './dto/export-report.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class ReportService {
  private readonly logger = new Logger(ReportService.name);

  constructor(private prisma: PrismaService) {}

  async getDashboardStats(tenantId: string) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    const weekStart = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      todaySales,
      todayPurchases,
      weekSales,
      monthSales,
      lowStockCount,
      expiring30Days,
      expiring60Days,
      expiring90Days,
      activeCustomers,
      activeSuppliers,
      pendingPurchases,
      totalInventoryValue,
      todayProfit,
      weekProfit,
      monthProfit,
    ] = await Promise.all([
      this.prisma.sale.aggregate({
        where: {
          tenantId,
          status: 'COMPLETED',
          saleDate: { gte: todayStart, lte: todayEnd },
        },
        _sum: { totalAmount: true },
        _count: true,
      }),
      this.prisma.purchase.aggregate({
        where: {
          tenantId,
          status: { in: ['CONFIRMED', 'PROCESSING', 'RECEIVED'] },
          orderDate: { gte: todayStart, lte: todayEnd },
        },
        _sum: { totalAmount: true },
        _count: true,
      }),
      this.prisma.sale.aggregate({
        where: {
          tenantId,
          status: 'COMPLETED',
          saleDate: { gte: weekStart },
        },
        _sum: { totalAmount: true },
      }),
      this.prisma.sale.aggregate({
        where: {
          tenantId,
          status: 'COMPLETED',
          saleDate: { gte: monthStart },
        },
        _sum: { totalAmount: true },
      }),
      this.getLowStockCount(tenantId),
      this.prisma.batch.count({
        where: {
          tenantId,
          status: 'ACTIVE',
          expiryDate: {
            gte: now,
            lte: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
          },
        },
      }),
      this.prisma.batch.count({
        where: {
          tenantId,
          status: 'ACTIVE',
          expiryDate: {
            gte: now,
            lte: new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000),
          },
        },
      }),
      this.prisma.batch.count({
        where: {
          tenantId,
          status: 'ACTIVE',
          expiryDate: {
            gte: now,
            lte: new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000),
          },
        },
      }),
      this.prisma.customer.count({ where: { tenantId, isActive: true } }),
      this.prisma.supplier.count({ where: { tenantId, isActive: true } }),
      this.prisma.purchase.count({
        where: {
          tenantId,
          status: { in: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'] },
        },
      }),
      this.calculateInventoryValue(tenantId),
      this.calculateProfit(tenantId, todayStart, todayEnd),
      this.calculateProfit(tenantId, weekStart, todayEnd),
      this.calculateProfit(tenantId, monthStart, todayEnd),
    ]);

    return {
      today: {
        salesCount: todaySales._count,
        salesRevenue: Number(todaySales._sum.totalAmount ?? 0),
        purchasesCount: todayPurchases._count,
        purchasesAmount: Number(todayPurchases._sum.totalAmount ?? 0),
        profit: Number(todayProfit),
      },
      thisWeek: {
        revenue: Number(weekSales._sum.totalAmount ?? 0),
        profit: Number(weekProfit),
      },
      thisMonth: {
        revenue: Number(monthSales._sum.totalAmount ?? 0),
        profit: Number(monthProfit),
      },
      inventory: {
        lowStockCount,
        expiringIn30Days: expiring30Days,
        expiringIn60Days: expiring60Days,
        expiringIn90Days: expiring90Days,
        totalValue: totalInventoryValue,
      },
      activeCustomers,
      activeSuppliers,
      pendingPurchases,
    };
  }

  async getSalesReport(dto: SalesReportDto, tenantId: string) {
    const { startDate, endDate, groupBy = 'day', branchId, categoryId, customerId } = dto;

    const dateFilter: Prisma.DateTimeNullableFilter = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const where: Prisma.SaleWhereInput = {
      tenantId,
      status: { in: ['COMPLETED'] },
      ...(Object.keys(dateFilter).length > 0 && { saleDate: dateFilter }),
      ...(branchId && { branchId }),
      ...(customerId && { customerId }),
    };

    if (categoryId) {
      where.items = {
        some: {
          medicine: { categoryId },
        },
      };
    }

    const [sales, aggregation] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        orderBy: { saleDate: 'desc' },
        include: {
          customer: { select: { id: true, firstName: true, lastName: true } },
          branch: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.sale.aggregate({
        where,
        _sum: {
          totalAmount: true,
          taxAmount: true,
          discountAmount: true,
          subtotal: true,
        },
        _avg: { totalAmount: true },
        _count: true,
      }),
    ]);

    const salesCost = await this.calculateSalesCost(where, tenantId);

    const groupedData = this.groupSalesByPeriod(sales, groupBy);

    return {
      summary: {
        totalSales: aggregation._count,
        totalRevenue: Number(aggregation._sum.totalAmount ?? 0),
        totalTax: Number(aggregation._sum.taxAmount ?? 0),
        totalDiscount: Number(aggregation._sum.discountAmount ?? 0),
        totalSubtotal: Number(aggregation._sum.subtotal ?? 0),
        totalCost: salesCost,
        profit: Number(aggregation._sum.totalAmount ?? 0) - salesCost,
        profitMargin:
          Number(aggregation._sum.totalAmount ?? 0) > 0
            ? ((Number(aggregation._sum.totalAmount ?? 0) - salesCost) /
                Number(aggregation._sum.totalAmount ?? 1)) *
              100
            : 0,
        averageOrderValue: Number(aggregation._avg.totalAmount ?? 0),
      },
      groupedData,
      recentSales: sales.slice(0, 20).map((s) => ({
        ...s,
        totalAmount: Number(s.totalAmount),
        subtotal: Number(s.subtotal),
        taxAmount: Number(s.taxAmount),
        discountAmount: Number(s.discountAmount),
      })),
    };
  }

  async getInventoryReport(dto: InventoryReportDto, tenantId: string) {
    const { warehouseId, categoryId, medicineId, startDate, endDate } = dto;

    const where: Prisma.InventoryWhereInput = {
      tenantId,
      ...(warehouseId && { warehouseId }),
      ...(medicineId && { medicineId }),
    };

    if (categoryId) {
      where.medicine = { categoryId };
    }

    const [inventories, stockByWarehouse, stockByCategory, expiringBatches, stockValue] =
      await Promise.all([
        this.prisma.inventory.findMany({
          where,
          include: {
            medicine: { select: { id: true, name: true, category: { select: { id: true, name: true } } } },
            warehouse: { select: { id: true, name: true, type: true } },
          },
        }),
        this.prisma.inventory.groupBy({
          by: ['warehouseId'],
          where,
          _sum: { quantity: true },
        }),
        this.getCategoryStockBreakdown(where, tenantId),
        this.prisma.batch.findMany({
          where: {
            tenantId,
            status: 'ACTIVE',
            expiryDate: { not: null },
          },
          orderBy: { expiryDate: 'asc' },
          take: 50,
          include: {
            medicine: { select: { id: true, name: true } },
          },
        }),
        this.calculateInventoryValue(tenantId),
      ]);

    const warehouses = await this.prisma.warehouse.findMany({
      where: { tenantId },
      select: { id: true, name: true },
    });
    const warehouseMap = new Map(warehouses.map((w) => [w.id, w.name]));

    const expiryGroups = {
      within30: expiringBatches.filter(
        (b) => b.expiryDate && b.expiryDate <= new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) && b.expiryDate >= new Date(),
      ).length,
      within60: expiringBatches.filter(
        (b) => b.expiryDate && b.expiryDate <= new Date(Date.now() + 60 * 24 * 60 * 60 * 1000) && b.expiryDate >= new Date(),
      ).length,
      within90: expiringBatches.filter(
        (b) => b.expiryDate && b.expiryDate <= new Date(Date.now() + 90 * 24 * 60 * 60 * 1000) && b.expiryDate >= new Date(),
      ).length,
      expired: this.prisma.batch.count({
        where: {
          tenantId,
          expiryDate: { lt: new Date() },
          quantityRemaining: { gt: 0 },
        },
      }),
    };

    return {
      totalItems: inventories.length,
      totalQuantity: inventories.reduce((sum, i) => sum + Number(i.quantity), 0),
      totalReserved: inventories.reduce((sum, i) => sum + Number(i.reservedQuantity), 0),
      totalDamaged: inventories.reduce((sum, i) => sum + Number(i.damagedQuantity), 0),
      totalStockValue: stockValue,
      stockByWarehouse: stockByWarehouse.map((sw) => ({
        warehouseId: sw.warehouseId,
        warehouseName: warehouseMap.get(sw.warehouseId) || 'Unknown',
        quantity: Number(sw._sum.quantity ?? 0),
      })),
      stockByCategory,
      expiryAnalysis: expiryGroups,
      expiringBatches: expiringBatches.map((b) => ({
        id: b.id,
        batchNumber: b.batchNumber,
        medicineName: b.medicine?.name,
        expiryDate: b.expiryDate,
        quantityRemaining: Number(b.quantityRemaining),
      })),
    };
  }

  async getPurchaseReport(dto: PurchaseReportDto, tenantId: string) {
    const { startDate, endDate, supplierId, status, warehouseId } = dto;

    const dateFilter: Prisma.DateTimeNullableFilter = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const where: Prisma.PurchaseWhereInput = {
      tenantId,
      ...(Object.keys(dateFilter).length > 0 && { orderDate: dateFilter }),
      ...(supplierId && { supplierId }),
      ...(status && { status }),
      ...(warehouseId && { warehouseId }),
    };

    const [purchases, aggregation, bySupplier, byStatus, deliveryPerformance] =
      await Promise.all([
        this.prisma.purchase.findMany({
          where,
          orderBy: { orderDate: 'desc' },
          include: {
            supplier: { select: { id: true, name: true } },
            warehouse: { select: { id: true, name: true } },
            _count: { select: { items: true } },
          },
        }),
        this.prisma.purchase.aggregate({
          where,
          _sum: { totalAmount: true, subtotal: true, taxAmount: true, discountAmount: true, shippingAmount: true },
          _count: true,
        }),
        this.prisma.purchase.groupBy({
          by: ['supplierId'],
          where,
          _sum: { totalAmount: true },
          _count: true,
          orderBy: { _sum: { totalAmount: 'desc' } },
        }),
        this.prisma.purchase.groupBy({
          by: ['status'],
          where,
          _count: true,
          _sum: { totalAmount: true },
        }),
        this.calculateDeliveryPerformance(where, tenantId),
      ]);

    const supplierIds = bySupplier.map((s) => s.supplierId);
    const suppliers = await this.prisma.supplier.findMany({
      where: { id: { in: supplierIds }, tenantId },
      select: { id: true, name: true },
    });
    const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));

    return {
      summary: {
        totalOrders: aggregation._count,
        totalSpend: Number(aggregation._sum.totalAmount ?? 0),
        totalSubtotal: Number(aggregation._sum.subtotal ?? 0),
        totalTax: Number(aggregation._sum.taxAmount ?? 0),
        totalDiscount: Number(aggregation._sum.discountAmount ?? 0),
        totalShipping: Number(aggregation._sum.shippingAmount ?? 0),
      },
      bySupplier: bySupplier.map((bs) => ({
        supplierId: bs.supplierId,
        supplierName: supplierMap.get(bs.supplierId) || 'Unknown',
        totalSpend: Number(bs._sum.totalAmount ?? 0),
        orderCount: bs._count,
      })),
      byStatus: byStatus.map((bs) => ({
        status: bs.status,
        count: bs._count,
        totalAmount: Number(bs._sum.totalAmount ?? 0),
      })),
      deliveryPerformance,
      recentPurchases: purchases.slice(0, 20).map((p) => ({
        ...p,
        totalAmount: Number(p.totalAmount),
        subtotal: Number(p.subtotal),
        taxAmount: Number(p.taxAmount),
        discountAmount: Number(p.discountAmount),
        shippingAmount: Number(p.shippingAmount),
      })),
    };
  }

  async getProfitLossReport(dto: ProfitLossReportDto, tenantId: string) {
    const { startDate, endDate, categoryId, medicineId, branchId, groupBy = 'category' } = dto;

    const dateFilter: Prisma.DateTimeNullableFilter = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const salesWhere: Prisma.SaleWhereInput = {
      tenantId,
      status: 'COMPLETED',
      ...(Object.keys(dateFilter).length > 0 && { saleDate: dateFilter }),
      ...(branchId && { branchId }),
    };

    if (categoryId || medicineId) {
      salesWhere.items = {
        some: {
          ...(medicineId && { medicineId }),
          ...(categoryId && { medicine: { categoryId } }),
        },
      };
    }

    const [salesAgg, costData, categoryBreakdown, medicineBreakdown] = await Promise.all([
      this.prisma.sale.aggregate({
        where: salesWhere,
        _sum: { totalAmount: true, taxAmount: true, discountAmount: true, subtotal: true },
        _count: true,
      }),
      this.calculateSalesCost(salesWhere, tenantId),
      this.getPnlByCategory(tenantId, dateFilter),
      this.getPnlByMedicine(tenantId, dateFilter),
    ]);

    const revenue = Number(salesAgg._sum.totalAmount ?? 0);
    const cost = costData;
    const grossProfit = revenue - cost;
    const profitMargin = revenue > 0 ? (grossProfit / revenue) * 100 : 0;

    return {
      overview: {
        revenue,
        costOfGoodsSold: cost,
        grossProfit,
        grossProfitMargin: profitMargin,
        totalTax: Number(salesAgg._sum.taxAmount ?? 0),
        totalDiscount: Number(salesAgg._sum.discountAmount ?? 0),
        totalOrders: salesAgg._count,
        averageOrderValue: salesAgg._count > 0 ? revenue / salesAgg._count : 0,
      },
      byCategory: categoryBreakdown,
      byMedicine: medicineBreakdown.slice(0, 20),
    };
  }

  async getExpiryReport(tenantId: string, days = 90) {
    const now = new Date();
    const cutoff = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    const batches = await this.prisma.batch.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        quantityRemaining: { gt: 0 },
        expiryDate: {
          gte: now,
          lte: cutoff,
        },
      },
      orderBy: { expiryDate: 'asc' },
      include: {
        medicine: {
          select: {
            id: true,
            name: true,
            genericName: true,
            mrp: true,
            sellingPrice: true,
          },
        },
      },
    });

    const totalValue = batches.reduce(
      (sum, b) =>
        sum + Number(b.quantityRemaining) * Number(b.medicine?.sellingPrice ?? 0),
      0,
    );

    return {
      summary: {
        totalItems: batches.length,
        totalBatches: batches.length,
        estimatedValue: totalValue,
        daysThreshold: days,
      },
      batches: batches.map((b) => ({
        batchId: b.id,
        batchNumber: b.batchNumber,
        medicineName: b.medicine?.name,
        genericName: b.medicine?.genericName,
        mrp: b.medicine?.mrp ? Number(b.medicine.mrp) : null,
        sellingPrice: b.medicine?.sellingPrice ? Number(b.medicine.sellingPrice) : 0,
        quantityRemaining: Number(b.quantityRemaining),
        expiryDate: b.expiryDate,
        daysUntilExpiry: b.expiryDate
          ? Math.ceil((b.expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
          : 0,
        value: Number(b.quantityRemaining) * Number(b.medicine?.sellingPrice ?? 0),
      })),
    };
  }

  async getLowStockReport(tenantId: string) {
    const medicines = await this.prisma.medicineCatalog.findMany({
      where: { tenantId, isActive: true },
      select: {
        id: true,
        name: true,
        reorderLevel: true,
        reorderQuantity: true,
        minStockLevel: true,
        maxStockLevel: true,
        costPrice: true,
        sellingPrice: true,
      },
    });

    const inventoryAgg = await this.prisma.inventory.groupBy({
      by: ['medicineId'],
      where: { tenantId },
      _sum: { quantity: true },
    });

    const inventoryMap = new Map(
      inventoryAgg.map((i) => [i.medicineId, Number(i._sum.quantity ?? 0)]),
    );

    const lowStock = medicines
      .filter((m) => {
        const qty = inventoryMap.get(m.id) ?? 0;
        return qty <= Number(m.reorderLevel);
      })
      .map((m) => {
        const currentQty = inventoryMap.get(m.id) ?? 0;
        const reorderQty = Number(m.reorderQuantity);
        const recommendedPurchase = Math.max(reorderQty, currentQty > 0 ? reorderQty - currentQty : reorderQty);
        return {
          medicineId: m.id,
          medicineName: m.name,
          currentStock: currentQty,
          reorderLevel: Number(m.reorderLevel),
          reorderQuantity: Number(m.reorderQuantity),
          minStockLevel: Number(m.minStockLevel),
          maxStockLevel: Number(m.maxStockLevel),
          recommendedPurchaseQty: recommendedPurchase,
          costPrice: Number(m.costPrice),
          sellingPrice: Number(m.sellingPrice),
          estimatedCost: recommendedPurchase * Number(m.costPrice),
        };
      })
      .sort((a, b) => a.currentStock - b.currentStock);

    return {
      totalLowStock: lowStock.length,
      items: lowStock,
    };
  }

  async getTaxReport(dto: TaxReportDto, tenantId: string) {
    const { startDate, endDate } = dto;

    const dateFilter: Prisma.DateTimeNullableFilter = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const [salesTax, purchaseTax, salesByTaxRate, purchaseByTaxRate] = await Promise.all([
      this.prisma.sale.aggregate({
        where: {
          tenantId,
          status: 'COMPLETED',
          ...(Object.keys(dateFilter).length > 0 && { saleDate: dateFilter }),
        },
        _sum: { taxAmount: true, totalAmount: true },
        _count: true,
      }),
      this.prisma.purchase.aggregate({
        where: {
          tenantId,
          status: { in: ['RECEIVED', 'PARTIALLY_RECEIVED'] },
          ...(Object.keys(dateFilter).length > 0 && { orderDate: dateFilter }),
        },
        _sum: { taxAmount: true, totalAmount: true },
        _count: true,
      }),
      this.prisma.salesItem.groupBy({
        by: ['taxRate'],
        where: {
          sale: {
            tenantId,
            status: 'COMPLETED',
            ...(Object.keys(dateFilter).length > 0 && { saleDate: dateFilter }),
          },
        },
        _sum: { totalPrice: true },
        _count: true,
      }),
      this.prisma.purchaseItem.groupBy({
        by: ['taxRate'],
        where: {
          purchase: {
            tenantId,
            ...(Object.keys(dateFilter).length > 0 && { orderDate: dateFilter }),
          },
        },
        _sum: { totalPrice: true },
        _count: true,
      }),
    ]);

    const outputTax = Number(salesTax._sum.taxAmount ?? 0);
    const inputTax = Number(purchaseTax._sum.taxAmount ?? 0);

    return {
      summary: {
        outputTaxLiability: outputTax,
        inputTaxCredit: inputTax,
        netTaxPayable: outputTax - inputTax,
        totalSalesWithTax: Number(salesTax._sum.totalAmount ?? 0),
        totalPurchasesWithTax: Number(purchaseTax._sum.totalAmount ?? 0),
        salesCount: salesTax._count,
        purchaseCount: purchaseTax._count,
      },
      salesByTaxRate: salesByTaxRate.map((s) => ({
        taxRate: Number(s.taxRate),
        totalAmount: Number(s._sum.totalPrice ?? 0),
        taxAmount: (Number(s._sum.totalPrice ?? 0) * Number(s.taxRate)) / 100,
        count: s._count,
      })),
      purchaseByTaxRate: purchaseByTaxRate.map((p) => ({
        taxRate: Number(p.taxRate),
        totalAmount: Number(p._sum.totalPrice ?? 0),
        taxAmount: (Number(p._sum.totalPrice ?? 0) * Number(p.taxRate)) / 100,
        count: p._count,
      })),
    };
  }

  async getCustomerReport(dto: CustomerReportDto, tenantId: string) {
    const { startDate, endDate, limit = 10 } = dto;

    const dateFilter: Prisma.DateTimeNullableFilter = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const where: Prisma.SaleWhereInput = {
      tenantId,
      status: 'COMPLETED',
      customerId: { not: null },
      ...(Object.keys(dateFilter).length > 0 && { saleDate: dateFilter }),
    };

    const [customerSpend, totalCustomers, newCustomers] = await Promise.all([
      this.prisma.sale.groupBy({
        by: ['customerId'],
        where,
        _sum: { totalAmount: true },
        _count: true,
        orderBy: { _sum: { totalAmount: 'desc' } },
        take: limit,
      }),
      this.prisma.customer.count({ where: { tenantId, isActive: true } }),
      this.prisma.customer.count({
        where: {
          tenantId,
          isActive: true,
          ...(Object.keys(dateFilter).length > 0 && { createdAt: dateFilter }),
        },
      }),
    ]);

    const customerIds = customerSpend.map((c) => c.customerId!).filter(Boolean);
    const customers = await this.prisma.customer.findMany({
      where: { id: { in: customerIds }, tenantId },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true },
    });
    const customerMap = new Map(customers.map((c) => [c.id, c]));

    return {
      summary: {
        totalActiveCustomers: totalCustomers,
        newCustomersInPeriod: newCustomers,
        topCustomersCount: customerSpend.length,
      },
      topCustomers: customerSpend.map((cs) => {
        const c = customerMap.get(cs.customerId!);
        return {
          customerId: cs.customerId,
          firstName: c?.firstName,
          lastName: c?.lastName,
          email: c?.email,
          phone: c?.phone,
          totalSpent: Number(cs._sum.totalAmount ?? 0),
          totalPurchases: cs._count,
          averageOrderValue:
            cs._count > 0
              ? Number(cs._sum.totalAmount ?? 0) / cs._count
              : 0,
        };
      }),
    };
  }

  async getAuditTrail(dto: AuditReportDto, tenantId: string): Promise<PaginatedResult<any>> {
    const { startDate, endDate, action, entity, userId, page = 1, limit = 50 } = dto;
    const skip = (page - 1) * limit;

    const dateFilter: Prisma.DateTimeNullableFilter = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const where: Prisma.AuditLogWhereInput = {
      tenantId,
      ...(Object.keys(dateFilter).length > 0 && { createdAt: dateFilter }),
      ...(action && { action: action as any }),
      ...(entity && { entity }),
      ...(userId && { userId }),
    };

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page < Math.ceil(total / limit),
        hasPreviousPage: page > 1,
      },
    };
  }

  async exportReport(
    type: string,
    filters: any,
    format: ExportFormat,
    tenantId: string,
  ): Promise<{ csv: string; filename: string } | { queued: boolean; jobId: string }> {
    let csv = '';
    let filename = `${type}-report-${Date.now()}.csv`;

    switch (type) {
      case 'sales': {
        const report = await this.getSalesReport(filters || {}, tenantId);
        csv = this.jsonToCsv(report.recentSales || []);
        break;
      }
      case 'purchase': {
        const report = await this.getPurchaseReport(filters || {}, tenantId);
        csv = this.jsonToCsv(report.recentPurchases || []);
        break;
      }
      case 'inventory': {
        const report = await this.getInventoryReport(filters || {}, tenantId);
        csv = this.jsonToCsv(report.expiringBatches || []);
        break;
      }
      case 'expiry': {
        const report = await this.getExpiryReport(tenantId, filters?.days || 90);
        csv = this.jsonToCsv(report.batches || []);
        break;
      }
      case 'tax': {
        const report = await this.getTaxReport(filters || {}, tenantId);
        csv = this.jsonToCsv([
          report.summary,
          ...report.salesByTaxRate,
          ...report.purchaseByTaxRate,
        ]);
        break;
      }
      case 'customer': {
        const report = await this.getCustomerReport(filters || {}, tenantId);
        csv = this.jsonToCsv(report.topCustomers || []);
        break;
      }
      case 'audit': {
        const report = await this.getAuditTrail(filters || {}, tenantId);
        csv = this.jsonToCsv(report.data || []);
        break;
      }
      case 'profit-loss': {
        const report = await this.getProfitLossReport(filters || {}, tenantId);
        csv = this.jsonToCsv([
          report.overview,
          ...report.byCategory,
          ...report.byMedicine,
        ]);
        break;
      }
      default:
        throw new BadRequestException(`Unsupported export type: ${type}`);
    }

    if (format === 'pdf') {
      return {
        queued: true,
        jobId: `export-${tenantId}-${Date.now()}`,
      };
    }

    return { csv, filename };
  }

  async getSalesChart(tenantId: string, period = 'month') {
    const days = period === 'week' ? 7 : period === 'month' ? 30 : period === 'year' ? 365 : 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    startDate.setHours(0, 0, 0, 0);

    const sales = await this.prisma.sale.findMany({
      where: {
        tenantId,
        status: 'COMPLETED',
        saleDate: { gte: startDate },
      },
      select: {
        saleDate: true,
        totalAmount: true,
      },
      orderBy: { saleDate: 'asc' },
    });

    const dailyData = this.aggregateByDay(sales, days);
    return {
      labels: dailyData.map((d) => d.date),
      revenue: dailyData.map((d) => d.amount),
      orderCount: dailyData.map((d) => d.count),
    };
  }

  async getTopMedicines(tenantId: string, period = 'month', limit = 10) {
    const days = period === 'month' ? 30 : period === 'year' ? 365 : 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const topItems = await this.prisma.salesItem.groupBy({
      by: ['medicineId'],
      where: {
        sale: {
          tenantId,
          status: 'COMPLETED',
          saleDate: { gte: startDate },
        },
      },
      _sum: { quantity: true, totalPrice: true },
      orderBy: { _sum: { totalPrice: 'desc' } },
      take: limit,
    });

    const medicineIds = topItems.map((t) => t.medicineId);
    const medicines = await this.prisma.medicineCatalog.findMany({
      where: { id: { in: medicineIds }, tenantId },
      select: {
        id: true,
        name: true,
        genericName: true,
        category: { select: { id: true, name: true } },
      },
    });
    const medicineMap = new Map(medicines.map((m) => [m.id, m]));

    return topItems.map((t) => {
      const m = medicineMap.get(t.medicineId);
      return {
        medicineId: t.medicineId,
        medicineName: m?.name || 'Unknown',
        genericName: m?.genericName,
        categoryName: m?.category?.name,
        quantitySold: Number(t._sum.quantity ?? 0),
        totalRevenue: Number(t._sum.totalPrice ?? 0),
      };
    });
  }

  async getRevenueByCategoryChart(tenantId: string, period = 'month') {
    const days = period === 'month' ? 30 : period === 'year' ? 365 : 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const items = await this.prisma.salesItem.findMany({
      where: {
        sale: {
          tenantId,
          status: 'COMPLETED',
          saleDate: { gte: startDate },
        },
      },
      select: {
        totalPrice: true,
        quantity: true,
        medicine: {
          select: {
            category: { select: { id: true, name: true } },
          },
        },
      },
    });

    const categoryMap = new Map<string, { name: string; revenue: number; quantity: number }>();
    for (const item of items) {
      const catId = item.medicine?.category?.id || 'uncategorized';
      const catName = item.medicine?.category?.name || 'Uncategorized';
      if (!categoryMap.has(catId)) {
        categoryMap.set(catId, { name: catName, revenue: 0, quantity: 0 });
      }
      const entry = categoryMap.get(catId)!;
      entry.revenue += Number(item.totalPrice);
      entry.quantity += Number(item.quantity);
    }

    const sorted = Array.from(categoryMap.entries())
      .map(([id, data]) => ({ categoryId: id, ...data }))
      .sort((a, b) => b.revenue - a.revenue);

    return {
      labels: sorted.map((s) => s.name),
      revenue: sorted.map((s) => s.revenue),
      quantity: sorted.map((s) => s.quantity),
    };
  }

  private async getLowStockCount(tenantId: string): Promise<number> {
    const medicines = await this.prisma.medicineCatalog.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, reorderLevel: true },
    });

    const inventoryAgg = await this.prisma.inventory.groupBy({
      by: ['medicineId'],
      where: { tenantId },
      _sum: { quantity: true },
    });

    const inventoryMap = new Map(
      inventoryAgg.map((i) => [i.medicineId, Number(i._sum.quantity ?? 0)]),
    );

    return medicines.filter((m) => {
      const qty = inventoryMap.get(m.id) ?? 0;
      return qty <= Number(m.reorderLevel);
    }).length;
  }

  private async calculateInventoryValue(tenantId: string): Promise<number> {
    const inventories = await this.prisma.inventory.findMany({
      where: { tenantId },
      select: {
        quantity: true,
        medicine: { select: { costPrice: true } },
      },
    });

    return inventories.reduce(
      (sum, i) => sum + Number(i.quantity) * Number(i.medicine?.costPrice ?? 0),
      0,
    );
  }

  private async calculateProfit(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
  ): Promise<number> {
    const sales = await this.prisma.salesItem.findMany({
      where: {
        sale: {
          tenantId,
          status: 'COMPLETED',
          saleDate: { gte: dateFrom, lte: dateTo },
        },
      },
      select: { totalPrice: true, quantity: true, medicineId: true },
    });

    let revenue = 0;
    let totalCost = 0;

    for (const item of sales) {
      revenue += Number(item.totalPrice);
      const medicine = await this.prisma.medicineCatalog.findUnique({
        where: { id: item.medicineId, tenantId },
        select: { costPrice: true },
      });
      totalCost += Number(item.quantity) * Number(medicine?.costPrice ?? 0);
    }

    return revenue - totalCost;
  }

  private async calculateSalesCost(
    where: Prisma.SaleWhereInput,
    tenantId: string,
  ): Promise<number> {
    const items = await this.prisma.salesItem.findMany({
      where: { sale: where },
      select: { quantity: true, medicineId: true },
    });

    let totalCost = 0;
    const medicineIds = [...new Set(items.map((i) => i.medicineId))];
    const medicines = await this.prisma.medicineCatalog.findMany({
      where: { id: { in: medicineIds }, tenantId },
      select: { id: true, costPrice: true },
    });
    const costMap = new Map(medicines.map((m) => [m.id, Number(m.costPrice)]));

    for (const item of items) {
      totalCost += Number(item.quantity) * (costMap.get(item.medicineId) ?? 0);
    }

    return totalCost;
  }

  private async calculateDeliveryPerformance(
    where: Prisma.PurchaseWhereInput,
    tenantId: string,
  ) {
    const purchases = await this.prisma.purchase.findMany({
      where: {
        ...where,
        expectedDeliveryDate: { not: null },
        receivedDate: { not: null },
      },
      select: { expectedDeliveryDate: true, receivedDate: true },
    });

    if (purchases.length === 0) {
      return { onTime: 0, delayed: 0, averageDelay: 0, onTimePercentage: 0 };
    }

    let onTime = 0;
    let delayed = 0;
    let totalDelayDays = 0;

    for (const p of purchases) {
      const diff =
        (p.receivedDate!.getTime() - p.expectedDeliveryDate!.getTime()) /
        (1000 * 60 * 60 * 24);
      if (diff <= 0) {
        onTime++;
      } else {
        delayed++;
        totalDelayDays += diff;
      }
    }

    return {
      totalDeliveries: purchases.length,
      onTime,
      delayed,
      averageDelay: delayed > 0 ? totalDelayDays / delayed : 0,
      onTimePercentage: (onTime / purchases.length) * 100,
    };
  }

  private async getCategoryStockBreakdown(
    where: Prisma.InventoryWhereInput,
    tenantId: string,
  ) {
    const inventories = await this.prisma.inventory.findMany({
      where,
      select: {
        quantity: true,
        medicine: {
          select: {
            costPrice: true,
            sellingPrice: true,
            category: { select: { id: true, name: true } },
          },
        },
      },
    });

    const categoryMap = new Map<
      string,
      { name: string; quantity: number; value: number }
    >();

    for (const inv of inventories) {
      const catId = inv.medicine?.category?.id || 'uncategorized';
      const catName = inv.medicine?.category?.name || 'Uncategorized';
      if (!categoryMap.has(catId)) {
        categoryMap.set(catId, { name: catName, quantity: 0, value: 0 });
      }
      const entry = categoryMap.get(catId)!;
      entry.quantity += Number(inv.quantity);
      entry.value +=
        Number(inv.quantity) * Number(inv.medicine?.costPrice ?? 0);
    }

    return Array.from(categoryMap.entries()).map(([id, data]) => ({
      categoryId: id,
      categoryName: data.name,
      quantity: data.quantity,
      value: data.value,
    }));
  }

  private async getPnlByCategory(tenantId: string, dateFilter: any) {
    const items = await this.prisma.salesItem.findMany({
      where: {
        sale: {
          tenantId,
          status: 'COMPLETED',
          ...(Object.keys(dateFilter).length > 0 && { saleDate: dateFilter }),
        },
      },
      select: {
        totalPrice: true,
        quantity: true,
        medicine: {
          select: {
            costPrice: true,
            category: { select: { id: true, name: true } },
          },
        },
      },
    });

    const categoryMap = new Map<
      string,
      { name: string; revenue: number; cost: number }
    >();

    for (const item of items) {
      const catId = item.medicine?.category?.id || 'uncategorized';
      const catName = item.medicine?.category?.name || 'Uncategorized';
      if (!categoryMap.has(catId)) {
        categoryMap.set(catId, { name: catName, revenue: 0, cost: 0 });
      }
      const entry = categoryMap.get(catId)!;
      entry.revenue += Number(item.totalPrice);
      entry.cost +=
        Number(item.quantity) * Number(item.medicine?.costPrice ?? 0);
    }

    return Array.from(categoryMap.entries())
      .map(([id, data]) => ({
        categoryId: id,
        categoryName: data.name,
        revenue: data.revenue,
        cost: data.cost,
        profit: data.revenue - data.cost,
        profitMargin:
          data.revenue > 0
            ? ((data.revenue - data.cost) / data.revenue) * 100
            : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);
  }

  private async getPnlByMedicine(tenantId: string, dateFilter: any) {
    const items = await this.prisma.salesItem.findMany({
      where: {
        sale: {
          tenantId,
          status: 'COMPLETED',
          ...(Object.keys(dateFilter).length > 0 && { saleDate: dateFilter }),
        },
      },
      select: {
        totalPrice: true,
        quantity: true,
        medicineId: true,
        medicine: {
          select: { name: true, costPrice: true },
        },
      },
    });

    const medicineMap = new Map<
      string,
      { name: string; revenue: number; cost: number; quantity: number }
    >();

    for (const item of items) {
      if (!medicineMap.has(item.medicineId)) {
        medicineMap.set(item.medicineId, {
          name: item.medicine?.name || 'Unknown',
          revenue: 0,
          cost: 0,
          quantity: 0,
        });
      }
      const entry = medicineMap.get(item.medicineId)!;
      entry.revenue += Number(item.totalPrice);
      entry.cost +=
        Number(item.quantity) * Number(item.medicine?.costPrice ?? 0);
      entry.quantity += Number(item.quantity);
    }

    return Array.from(medicineMap.entries())
      .map(([id, data]) => ({
        medicineId: id,
        medicineName: data.name,
        quantity: data.quantity,
        revenue: data.revenue,
        cost: data.cost,
        profit: data.revenue - data.cost,
        profitMargin:
          data.revenue > 0
            ? ((data.revenue - data.cost) / data.revenue) * 100
            : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);
  }

  private groupSalesByPeriod(sales: any[], groupBy: string): any[] {
    const grouped = new Map<string, { date: string; count: number; amount: number }>();

    for (const sale of sales) {
      const d = new Date(sale.saleDate);
      let key: string;
      if (groupBy === 'month') {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      } else if (groupBy === 'week') {
        const startOfWeek = new Date(d);
        startOfWeek.setDate(d.getDate() - d.getDay());
        key = startOfWeek.toISOString().split('T')[0];
      } else {
        key = d.toISOString().split('T')[0];
      }

      if (!grouped.has(key)) {
        grouped.set(key, { date: key, count: 0, amount: 0 });
      }
      const entry = grouped.get(key)!;
      entry.count++;
      entry.amount += Number(sale.totalAmount);
    }

    return Array.from(grouped.values()).sort((a, b) => a.date.localeCompare(b.date));
  }

  private aggregateByDay(
    data: { saleDate: Date; totalAmount: any }[],
    days: number,
  ): { date: string; amount: number; count: number }[] {
    const result = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      const dayData = data.filter(
        (d) => new Date(d.saleDate).toISOString().split('T')[0] === dateStr,
      );
      result.push({
        date: dateStr,
        amount: dayData.reduce((sum, d) => sum + Number(d.totalAmount), 0),
        count: dayData.length,
      });
    }
    return result;
  }

  private jsonToCsv(data: any[]): string {
    if (!data || data.length === 0) return '';

    const flatten = (obj: any, prefix = ''): Record<string, any> => {
      const result: Record<string, any> = {};
      for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
          Object.assign(result, flatten(val, `${prefix}${key}.`));
        } else {
          result[`${prefix}${key}`] =
            val instanceof Date ? val.toISOString() : val;
        }
      }
      return result;
    };

    const flatData = data.map((row) => flatten(row));
    const headers = Object.keys(flatData[0]);

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '';
      const str = String(val);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = flatData.map((row) =>
      headers.map((h) => escapeCsv(row[h])).join(','),
    );

    return [headers.join(','), ...rows].join('\n');
  }
}
