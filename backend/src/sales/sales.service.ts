import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/types';
import { CreateSaleDto, UpdateSaleDto, AddPaymentDto, SaleQueryDto, ReturnItemsDto, CancelSaleDto } from './dto';
import { Prisma, PaymentMethod, SaleStatus } from '@prisma/client';

@Injectable()
export class SalesService {
  private readonly logger = new Logger(SalesService.name);

  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string, query: SaleQueryDto = {}): Promise<PaginatedResult<any>> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const where: any = {};

    if (query.status) where.status = query.status;
    if (query.customerId) where.customerId = query.customerId;
    if (query.branchId) where.branchId = query.branchId;
    if (query.paymentMethod) where.paymentMethod = query.paymentMethod;
    if (query.startDate || query.endDate) {
      where.saleDate = {};
      if (query.startDate) where.saleDate.gte = new Date(query.startDate);
      if (query.endDate) where.saleDate.lte = new Date(query.endDate);
    }

    const sortField = query.sortBy || 'saleDate';
    const sortDir = query.sortOrder || 'desc';

    const [data, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortField]: sortDir },
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
          branch: { select: { id: true, name: true, code: true } },
          createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
          _count: { select: { items: true, payments: true } },
        },
      }),
      this.prisma.sale.count({ where }),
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

  async findById(id: string, _tenantId: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            medicine: { select: { id: true, name: true, genericName: true, barcode: true, unitOfMeasure: true } },
            batch: { select: { id: true, batchNumber: true, expiryDate: true } },
          },
        },
        customer: true,
        branch: true,
        createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    return sale;
  }

  async create(dto: CreateSaleDto, tenantId: string, userId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: dto.branchId },
      include: { warehouses: { select: { id: true, name: true } } },
    });
    if (!branch) throw new NotFoundException('Branch not found');

    if (dto.customerId) {
      const customer = await this.prisma.customer.findFirst({ where: { id: dto.customerId } });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    const invoiceNumber = await this.generateInvoiceNumber(tenantId);

    let subtotal = 0;
    let taxAmount = 0;
    let discountAmount = 0;
    const saleItems: any[] = [];

    for (const item of dto.items) {
      const med = await this.prisma.medicineCatalog.findFirst({ where: { id: item.medicineId } });
      if (!med) throw new NotFoundException(`Medicine ${item.medicineId} not found`);

      const quantity = Number(item.quantity);
      const unitPrice = Number(item.unitPrice);
      const taxRate = Number(item.taxRate || 0);
      const discountRate = Number(item.discountRate || 0);

      const warehouseIds = branch.warehouses.map((w) => w.id);
      const availableStock = await this.getAvailableStock(item.medicineId, item.batchId, warehouseIds);

      if (availableStock < quantity) {
        throw new BadRequestException(
          `Insufficient stock for ${med.name}. Available: ${availableStock}, Requested: ${quantity}`,
        );
      }

      const lineSubtotal = unitPrice * quantity;
      const lineTax = lineSubtotal * (taxRate / 100);
      const lineDiscount = lineSubtotal * (discountRate / 100);
      const totalPrice = lineSubtotal + lineTax - lineDiscount;

      subtotal += lineSubtotal;
      taxAmount += lineTax;
      discountAmount += lineDiscount;

      const costPrice = item.costPrice ? Number(item.costPrice) : Number(med.costPrice);

      saleItems.push({
        medicineId: item.medicineId,
        batchId: item.batchId || undefined,
        quantity,
        unitPrice,
        taxRate,
        discountRate,
        totalPrice,
        costPrice,
        notes: undefined,
      });
    }

    const totalAmount = subtotal + taxAmount - discountAmount;
    const amountPaid = dto.amountPaid !== undefined ? Number(dto.amountPaid) : totalAmount;
    const balanceDue = Math.max(0, totalAmount - amountPaid);
    const warehouseIds = branch.warehouses.map((w) => w.id);

    const sale = await this.prisma.$transaction(async (tx) => {
      for (const si of saleItems) {
        await this.decrementInventory(tx, si.medicineId, si.batchId, Number(si.quantity), warehouseIds);
      }

      const paymentMethod: PaymentMethod = dto.paymentMethod || 'CASH';

      const created = await tx.sale.create({
        data: {
          tenantId,
          invoiceNumber,
          branchId: dto.branchId,
          customerId: dto.customerId || undefined,
          saleDate: new Date(),
          subtotal,
          taxAmount,
          discountAmount,
          totalAmount,
          amountPaid,
          balanceDue,
          status: 'COMPLETED',
          paymentMethod,
          notes: dto.notes || undefined,
          createdById: userId,
          items: { create: saleItems },
        },
        include: {
          items: { include: { medicine: { select: { id: true, name: true, barcode: true } } } },
          customer: { select: { id: true, firstName: true, lastName: true } },
          branch: { select: { id: true, name: true } },
          createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      });

      if (amountPaid > 0) {
        await tx.payment.create({
          data: {
            tenantId,
            saleId: created.id,
            amount: amountPaid,
            paymentMethod,
            paymentDate: new Date(),
            status: 'COMPLETED',
          },
        });
      }

      return created;
    });

    this.logger.log(`Sale ${invoiceNumber} completed: ${totalAmount} | Balance: ${balanceDue}`);
    return sale;
  }

  async update(id: string, dto: UpdateSaleDto, tenantId: string) {
    const sale = await this.findById(id, tenantId);
    if (['VOIDED', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(sale.status)) {
      throw new BadRequestException(`Cannot update sale in ${sale.status} status`);
    }

    const updateData: any = {};
    if (dto.notes !== undefined) updateData.notes = dto.notes;

    const updated = await this.prisma.sale.update({
      where: { id },
      data: updateData,
      include: {
        items: { include: { medicine: { select: { id: true, name: true } } } },
        customer: { select: { id: true, firstName: true, lastName: true } },
        branch: { select: { id: true, name: true } },
      },
    });

    this.logger.log(`Sale ${id} updated`);
    return updated;
  }

  async cancel(id: string, dto: CancelSaleDto, tenantId: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: { items: true, branch: { include: { warehouses: { select: { id: true } } } } },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    if (['VOIDED', 'REFUNDED'].includes(sale.status)) {
      throw new BadRequestException(`Cannot cancel sale in ${sale.status} status`);
    }

    const warehouseIds = sale.branch.warehouses.map((w) => w.id);

    await this.prisma.$transaction(async (tx) => {
      for (const item of sale.items) {
        await this.restoreInventory(tx, item.medicineId, item.batchId ?? undefined, Number(item.quantity), warehouseIds);

        if (item.batchId) {
          await tx.batch.update({
            where: { id: item.batchId },
            data: { quantityRemaining: { increment: Number(item.quantity) } },
          });
        }
      }

      await tx.sale.update({
        where: { id },
        data: {
          status: 'VOIDED',
          notes: sale.notes
            ? `${sale.notes}\n[VOID REASON]: ${dto.reason}`
            : `[VOID REASON]: ${dto.reason}`,
        },
      });
    });

    this.logger.log(`Sale ${id} voided: ${dto.reason}`);
    return this.findById(id, tenantId);
  }

  async processReturn(dto: ReturnItemsDto, tenantId: string, _userId: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id: dto.saleId },
      include: { items: true, branch: { include: { warehouses: { select: { id: true } } } } },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    if (!['COMPLETED', 'PARTIALLY_REFUNDED'].includes(sale.status)) {
      throw new BadRequestException(`Cannot process return for sale in ${sale.status} status`);
    }

    const warehouseIds = sale.branch.warehouses.map((w) => w.id);
    let totalRefundAmount = 0;
    const returnItemsResult: any[] = [];

    await this.prisma.$transaction(async (tx) => {
      for (const returnItem of dto.items) {
        const saleItem = sale.items.find((i) => i.id === returnItem.salesItemId);
        if (!saleItem) {
          throw new BadRequestException(`Sales item ${returnItem.salesItemId} not found in this sale`);
        }

        const returnQty = Number(returnItem.quantity);
        if (returnQty > Number(saleItem.quantity)) {
          throw new BadRequestException(
            `Return quantity ${returnQty} exceeds sold quantity ${saleItem.quantity}`,
          );
        }

        const refundAmount = (Number(saleItem.totalPrice) * returnQty) / Number(saleItem.quantity);
        totalRefundAmount += refundAmount;

        returnItemsResult.push({
          salesItemId: returnItem.salesItemId,
          medicineId: saleItem.medicineId,
          quantity: returnQty,
          unitPrice: Number(saleItem.unitPrice),
          refundAmount: Math.round(refundAmount * 100) / 100,
          reason: returnItem.reason || 'Customer return',
        });

        await this.restoreInventory(
          tx,
          saleItem.medicineId,
          saleItem.batchId ?? undefined,
          returnQty,
          warehouseIds,
        );

        if (saleItem.batchId) {
          await tx.batch.update({
            where: { id: saleItem.batchId },
            data: { quantityRemaining: { increment: returnQty } },
          });
        }
      }

      const isFullRefund = dto.items.length >= sale.items.length;
      const newStatus: SaleStatus = isFullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

      await tx.sale.update({
        where: { id: dto.saleId },
        data: {
          status: newStatus,
          notes: dto.reason ? `${sale.notes || ''}\n[RETURN]: ${dto.reason}` : sale.notes || undefined,
        },
      });
    });

    this.logger.log(`Return processed for sale ${dto.saleId}. Refund: ${totalRefundAmount}`);

    return {
      saleId: dto.saleId,
      totalRefundAmount: Math.round(totalRefundAmount * 100) / 100,
      items: returnItemsResult,
      status: dto.items.length >= sale.items.length ? 'FULL_REFUND' : 'PARTIAL_REFUND',
    };
  }

  async getDailySales(tenantId: string, date?: string) {
    const targetDate = date ? new Date(date) : new Date();
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

    const where: Prisma.SaleWhereInput = {
      saleDate: { gte: startOfDay, lt: endOfDay },
      status: { not: 'VOIDED' },
    };

    const [summary, sales, byPaymentMethod] = await Promise.all([
      this.prisma.sale.aggregate({
        where,
        _count: true,
        _sum: { totalAmount: true, amountPaid: true, balanceDue: true, subtotal: true, taxAmount: true, discountAmount: true },
      }),
      this.prisma.sale.findMany({
        where,
        include: {
          items: { include: { medicine: { select: { name: true } } } },
          branch: { select: { name: true } },
          customer: { select: { firstName: true, lastName: true } },
          createdBy: { select: { firstName: true, lastName: true } },
        },
        orderBy: { saleDate: 'desc' },
      }),
      this.prisma.sale.groupBy({
        by: ['paymentMethod'],
        where,
        _count: true,
        _sum: { totalAmount: true },
      }),
    ]);

    return {
      date: startOfDay.toISOString().split('T')[0],
      totalSales: summary._count,
      totalAmount: summary._sum?.totalAmount || 0,
      totalPaid: summary._sum?.amountPaid || 0,
      totalBalance: summary._sum?.balanceDue || 0,
      totalTax: summary._sum?.taxAmount || 0,
      totalDiscount: summary._sum?.discountAmount || 0,
      averageOrderValue:
        summary._count && summary._count > 0
          ? Math.round((Number(summary._sum?.totalAmount || 0) / summary._count) * 100) / 100
          : 0,
      byPaymentMethod: (byPaymentMethod as any[])
        .filter((p) => p.paymentMethod !== null)
        .map((p) => ({ method: p.paymentMethod, count: p._count, totalAmount: p._sum.totalAmount })),
      sales,
    };
  }

  async getSalesReport(startDate: string, endDate: string, tenantId: string, branchId?: string, _groupBy?: string) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);

    const statusFilter: SaleStatus[] = ['COMPLETED', 'PARTIALLY_REFUNDED'];
    const where: Prisma.SaleWhereInput = {
      saleDate: { gte: start, lte: end },
      status: { in: statusFilter },
    };
    if (branchId) where.branchId = branchId;

    const [summary, byBranch, byPaymentMethod, topItems, totalItemsAgg] = await Promise.all([
      this.prisma.sale.aggregate({
        where,
        _count: true,
        _sum: { totalAmount: true, subtotal: true, taxAmount: true, discountAmount: true, amountPaid: true, balanceDue: true },
      }),
      this.prisma.sale.groupBy({
        by: ['branchId'],
        where,
        _count: true,
        _sum: { totalAmount: true },
      }),
      this.prisma.sale.groupBy({
        by: ['paymentMethod'],
        where,
        _count: true,
        _sum: { totalAmount: true },
      }),
      this.prisma.salesItem.groupBy({
        by: ['medicineId'],
        where: { sale: where },
        _sum: { quantity: true, totalPrice: true },
        orderBy: { _sum: { totalPrice: 'desc' } },
        take: 20,
      }),
      this.prisma.salesItem.aggregate({
        where: { sale: where },
        _sum: { quantity: true },
      }),
    ]);

    const branchIds: string[] = (byBranch as any[]).filter((b) => b.branchId).map((b) => b.branchId!);
    const branches = branchIds.length > 0
      ? await this.prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true } })
      : [];
    const branchMap = new Map(branches.map((b) => [b.id, b.name]));

    const medicineIds: string[] = (topItems as any[]).map((i) => i.medicineId);
    const meds = medicineIds.length > 0
      ? await this.prisma.medicineCatalog.findMany({ where: { id: { in: medicineIds } }, select: { id: true, name: true } })
      : [];
    const medicineMap = new Map(meds.map((m) => [m.id, m.name]));

    let hourlyBreakdown: any[] = [];
    let profitData: any[] = [];

    try {
      hourlyBreakdown = await this.prisma.$queryRawUnsafe<any[]>(`
        SELECT EXTRACT(HOUR FROM "saleDate")::int as hour, COUNT(*)::int as count,
               COALESCE(SUM("totalAmount"), 0) as total
        FROM "Sale"
        WHERE "tenantId" = '${tenantId}'
          AND "saleDate" >= '${start.toISOString()}'
          AND "saleDate" <= '${end.toISOString()}'
          AND "status" IN ('COMPLETED', 'PARTIALLY_REFUNDED')
          AND "deletedAt" IS NULL
          ${branchId ? `AND "branchId" = '${branchId}'` : ''}
        GROUP BY EXTRACT(HOUR FROM "saleDate") ORDER BY hour
      `);

      profitData = await this.prisma.$queryRawUnsafe<any[]>(`
        SELECT COALESCE(SUM(si."totalPrice" - (si."costPrice" * si.quantity)), 0) as grossProfit,
               COALESCE(SUM(si."totalPrice"), 0) as totalRevenue,
               COALESCE(SUM(si."costPrice" * si.quantity), 0) as totalCost
        FROM "SalesItem" si
        JOIN "Sale" s ON si."saleId" = s.id
        WHERE s."tenantId" = '${tenantId}'
          AND s."saleDate" >= '${start.toISOString()}'
          AND s."saleDate" <= '${end.toISOString()}'
          AND s."status" IN ('COMPLETED', 'PARTIALLY_REFUNDED')
          AND s."deletedAt" IS NULL
          ${branchId ? `AND s."branchId" = '${branchId}'` : ''}
      `);
    } catch (err: unknown) {
      this.logger.warn(`Raw query error: ${err instanceof Error ? err.message : String(err)}`);
    }

    const profit = profitData.length > 0
      ? {
          grossProfit: Number(profitData[0].grossprofit || 0),
          totalRevenue: Number(profitData[0].totalrevenue || 0),
          totalCost: Number(profitData[0].totalcost || 0),
          profitMargin:
            Number(profitData[0].totalrevenue || 0) > 0
              ? Math.round((profitData[0].grossprofit / profitData[0].totalrevenue) * 10000) / 100
              : 0,
        }
      : null;

    return {
      period: { startDate, endDate },
      summary: {
        totalSales: summary._count,
        totalAmount: summary._sum?.totalAmount || 0,
        totalSubtotal: summary._sum?.subtotal || 0,
        totalTax: summary._sum?.taxAmount || 0,
        totalDiscount: summary._sum?.discountAmount || 0,
        totalPaid: summary._sum?.amountPaid || 0,
        totalBalance: summary._sum?.balanceDue || 0,
        totalItemsSold: totalItemsAgg._sum?.quantity || 0,
        averageOrderValue:
          summary._count && summary._count > 0
            ? Math.round((Number(summary._sum?.totalAmount || 0) / summary._count) * 100) / 100
            : 0,
      },
      profit,
      byBranch: (byBranch as any[])
        .filter((b) => b.branchId)
        .map((b) => ({
          branchId: b.branchId,
          branchName: branchMap.get(b.branchId!) || 'Unknown',
          count: b._count,
          totalAmount: b._sum.totalAmount,
        })),
      byPaymentMethod: (byPaymentMethod as any[])
        .filter((p) => p.paymentMethod !== null)
        .map((p) => ({ method: p.paymentMethod, count: p._count, totalAmount: p._sum.totalAmount })),
      topSellingMedicines: (topItems as any[]).map((i) => ({
        medicineId: i.medicineId,
        medicineName: medicineMap.get(i.medicineId) || 'Unknown',
        quantitySold: i._sum.quantity,
        totalRevenue: i._sum.totalPrice,
      })),
      hourlyBreakdown,
    };
  }

  async getSalesByCustomer(customerId: string, _tenantId: string) {
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId } });
    if (!customer) throw new NotFoundException('Customer not found');

    const [sales, totalAgg] = await Promise.all([
      this.prisma.sale.findMany({
        where: { customerId },
        include: {
          items: { include: { medicine: { select: { id: true, name: true } } } },
          branch: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
        orderBy: { saleDate: 'desc' },
      }),
      this.prisma.sale.aggregate({
        where: { customerId, status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] } },
        _sum: { totalAmount: true, amountPaid: true, balanceDue: true },
        _count: true,
      }),
    ]);

    return {
      customer,
      summary: {
        totalPurchases: totalAgg._count,
        totalSpent: totalAgg._sum?.totalAmount || 0,
        totalPaid: totalAgg._sum?.amountPaid || 0,
        totalBalance: totalAgg._sum?.balanceDue || 0,
      },
      sales,
    };
  }

  async getSalesByBranch(branchId: string, _tenantId: string) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId } });
    if (!branch) throw new NotFoundException('Branch not found');

    const [sales, totalAgg] = await Promise.all([
      this.prisma.sale.findMany({
        where: { branchId },
        include: {
          items: { include: { medicine: { select: { id: true, name: true } } } },
          customer: { select: { id: true, firstName: true, lastName: true } },
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { items: true } },
        },
        orderBy: { saleDate: 'desc' },
      }),
      this.prisma.sale.aggregate({
        where: { branchId, status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] } },
        _sum: { totalAmount: true, balanceDue: true },
        _count: true,
      }),
    ]);

    return {
      branch,
      summary: {
        totalSales: totalAgg._count,
        totalAmount: totalAgg._sum?.totalAmount || 0,
        totalBalance: totalAgg._sum?.balanceDue || 0,
      },
      sales,
    };
  }

  async getPendingPayments(_tenantId: string) {
    const [pending, totalAgg] = await Promise.all([
      this.prisma.sale.findMany({
        where: { balanceDue: { gt: 0 }, status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] } },
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, phone: true } },
          branch: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
        orderBy: { saleDate: 'desc' },
      }),
      this.prisma.sale.aggregate({
        where: { balanceDue: { gt: 0 }, status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] } },
        _sum: { balanceDue: true, totalAmount: true, amountPaid: true },
        _count: true,
      }),
    ]);

    return {
      totalPending: totalAgg._count,
      totalBalanceDue: totalAgg._sum?.balanceDue || 0,
      totalAmount: totalAgg._sum?.totalAmount || 0,
      totalPaid: totalAgg._sum?.amountPaid || 0,
      pendingSales: pending,
    };
  }

  async recordPayment(id: string, dto: AddPaymentDto, tenantId: string) {
    const sale = await this.prisma.sale.findUnique({ where: { id } });
    if (!sale) throw new NotFoundException('Sale not found');
    if (['VOIDED', 'REFUNDED'].includes(sale.status)) {
      throw new BadRequestException(`Cannot record payment for sale in ${sale.status} status`);
    }

    const amount = Number(dto.amount);
    const newAmountPaid = Number(sale.amountPaid) + amount;
    const newBalance = Math.max(0, Number(sale.totalAmount) - newAmountPaid);
    const newStatus: SaleStatus = newBalance <= 0 ? 'COMPLETED' : (sale.status as SaleStatus);

    await this.prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          tenantId,
          saleId: id,
          amount,
          paymentMethod: dto.method,
          paymentDate: new Date(),
          referenceNumber: dto.reference ?? undefined,
          status: 'COMPLETED',
          notes: dto.notes || undefined,
        },
      });

      await tx.sale.update({
        where: { id },
        data: { amountPaid: newAmountPaid, balanceDue: newBalance, status: newStatus, paymentMethod: dto.method },
      });
    });

    this.logger.log(`Payment of ${amount} recorded for sale ${id}. Balance remaining: ${newBalance}`);
    return this.findById(id, tenantId);
  }

  async getStats(_tenantId: string) {
    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    const statusFilter: SaleStatus[] = ['COMPLETED', 'PARTIALLY_REFUNDED'];
    const whereToday: Prisma.SaleWhereInput = { saleDate: { gte: startOfToday }, status: { in: statusFilter } };
    const whereMonth: Prisma.SaleWhereInput = { saleDate: { gte: startOfMonth }, status: { in: statusFilter } };

    const [todayStats, monthStats, topItems] = await Promise.all([
      this.prisma.sale.aggregate({
        where: whereToday,
        _count: true,
        _sum: { totalAmount: true, amountPaid: true, balanceDue: true },
      }),
      this.prisma.sale.aggregate({
        where: whereMonth,
        _count: true,
        _sum: { totalAmount: true, amountPaid: true, balanceDue: true },
      }),
      this.prisma.salesItem.groupBy({
        by: ['medicineId'],
        where: { sale: whereMonth },
        _sum: { quantity: true, totalPrice: true },
        orderBy: { _sum: { totalPrice: 'desc' } },
        take: 10,
      }),
    ]);

    const medicineIds: string[] = (topItems as any[]).map((i) => i.medicineId);
    const meds = medicineIds.length > 0
      ? await this.prisma.medicineCatalog.findMany({ where: { id: { in: medicineIds } }, select: { id: true, name: true } })
      : [];
    const medicineMap = new Map(meds.map((m) => [m.id, m.name]));

    return {
      today: {
        totalSales: todayStats._count || 0,
        totalRevenue: todayStats._sum?.totalAmount || 0,
        totalPaid: todayStats._sum?.amountPaid || 0,
        totalBalance: todayStats._sum?.balanceDue || 0,
        averageOrderValue:
          todayStats._count && todayStats._count > 0
            ? Math.round((Number(todayStats._sum?.totalAmount || 0) / todayStats._count) * 100) / 100
            : 0,
      },
      thisMonth: {
        totalSales: monthStats._count || 0,
        totalRevenue: monthStats._sum?.totalAmount || 0,
        totalPaid: monthStats._sum?.amountPaid || 0,
        totalBalance: monthStats._sum?.balanceDue || 0,
        averageOrderValue:
          monthStats._count && monthStats._count > 0
            ? Math.round((Number(monthStats._sum?.totalAmount || 0) / monthStats._count) * 100) / 100
            : 0,
      },
      topItems: (topItems as any[]).map((i) => ({
        medicineId: i.medicineId,
        medicineName: medicineMap.get(i.medicineId) || 'Unknown',
        quantitySold: i._sum.quantity,
        totalRevenue: i._sum.totalPrice,
      })),
    };
  }

  private async generateInvoiceNumber(tenantId: string): Promise<string> {
    const now = new Date();
    const dateStr =
      now.getFullYear().toString() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0');
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const count = await this.prisma.sale.count({ where: { createdAt: { gte: startOfDay } } });
    const seq = String(count + 1).padStart(5, '0');
    return `INV-${dateStr}-${seq}`;
  }

  private async getAvailableStock(medicineId: string, batchId: string | undefined, warehouseIds: string[]): Promise<number> {
    const where: any = { medicineId };
    if (warehouseIds.length > 0) where.warehouseId = { in: warehouseIds };
    if (batchId) where.batchId = batchId;
    const result = await this.prisma.inventory.aggregate({ where, _sum: { quantity: true } });
    return Number(result._sum?.quantity || 0);
  }

  private async decrementInventory(
    tx: Prisma.TransactionClient,
    medicineId: string,
    batchId: string | undefined,
    quantity: number,
    warehouseIds: string[],
  ) {
    let remaining = quantity;
    const where: any = { medicineId, quantity: { gt: 0 } };
    if (warehouseIds.length > 0) where.warehouseId = { in: warehouseIds };
    if (batchId) where.batchId = batchId;

    const inventories = await tx.inventory.findMany({ where, orderBy: { updatedAt: 'asc' } });
    for (const inv of inventories) {
      if (remaining <= 0) break;
      const available = Number(inv.quantity);
      const toDecrement = Math.min(available, remaining);
      await tx.inventory.update({
        where: { id: inv.id },
        data: { quantity: { decrement: toDecrement }, lastMovementAt: new Date() },
      });
      remaining -= toDecrement;
    }

    if (remaining > 0) {
      throw new BadRequestException(`Insufficient stock for medicine ${medicineId}. Shortfall: ${remaining}`);
    }
  }

  private async restoreInventory(
    tx: Prisma.TransactionClient,
    medicineId: string,
    batchId: string | undefined,
    quantity: number,
    warehouseIds: string[],
  ) {
    const where: any = { medicineId };
    if (warehouseIds.length > 0) where.warehouseId = { in: warehouseIds };
    if (batchId) where.batchId = batchId;

    const inventory = await tx.inventory.findFirst({ where, orderBy: { updatedAt: 'desc' } });
    if (inventory) {
      await tx.inventory.update({
        where: { id: inventory.id },
        data: { quantity: { increment: quantity }, lastMovementAt: new Date() },
      });
    } else if (warehouseIds.length > 0) {
      await tx.inventory.create({
        data: {
          tenantId: '', // Will be set by Prisma middleware or fallback
          warehouseId: warehouseIds[0],
          medicineId,
          batchId: batchId || undefined,
          quantity,
          lastMovementAt: new Date(),
        },
      });
    }
  }
}
