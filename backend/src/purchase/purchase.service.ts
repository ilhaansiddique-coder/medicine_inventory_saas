import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/types';
import { CreatePurchaseDto, UpdatePurchaseDto, ReceiveOrderDto, PurchaseQueryDto, CancelOrderDto } from './dto';
import { Prisma, OrderStatus } from '@prisma/client';

@Injectable()
export class PurchaseService {
  private readonly logger = new Logger(PurchaseService.name);

  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string, query: PurchaseQueryDto = {}): Promise<PaginatedResult<any>> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const where: any = {};

    if (query.status) where.status = query.status;
    if (query.supplierId) where.supplierId = query.supplierId;
    if (query.warehouseId) where.warehouseId = query.warehouseId;
    if (query.startDate || query.endDate) {
      where.orderDate = {};
      if (query.startDate) where.orderDate.gte = new Date(query.startDate);
      if (query.endDate) where.orderDate.lte = new Date(query.endDate);
    }

    const sortField = query.sortBy || 'orderDate';
    const sortDir = query.sortOrder || 'desc';

    const [data, total] = await Promise.all([
      this.prisma.purchase.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortField]: sortDir },
        include: {
          supplier: { select: { id: true, name: true, code: true } },
          warehouse: { select: { id: true, name: true, code: true } },
          createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.purchase.count({ where }),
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
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            medicine: {
              select: { id: true, name: true, genericName: true, barcode: true, unitOfMeasure: true },
            },
          },
        },
        supplier: true,
        warehouse: true,
        createdBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        approvedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        batches: true,
      },
    });
    if (!purchase) throw new NotFoundException('Purchase order not found');
    return purchase;
  }

  async create(dto: CreatePurchaseDto, tenantId: string, userId: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id: dto.supplierId } });
    if (!supplier) throw new NotFoundException('Supplier not found');

    const warehouse = await this.prisma.warehouse.findFirst({ where: { id: dto.warehouseId } });
    if (!warehouse) throw new NotFoundException('Warehouse not found');

    const orderNumber = await this.generateOrderNumber(tenantId);

    let subtotal = 0;
    let taxAmount = 0;
    let discountAmount = 0;
    const purchaseItems: any[] = [];

    for (const item of dto.items) {
      const med = await this.prisma.medicineCatalog.findFirst({ where: { id: item.medicineId } });
      if (!med) throw new NotFoundException(`Medicine ${item.medicineId} not found`);

      const unitPrice = Number(item.unitPrice);
      const quantity = Number(item.quantity);
      const taxRate = Number(item.taxRate || 0);
      const discountRate = Number(item.discountRate || 0);

      const lineSubtotal = unitPrice * quantity;
      const lineTax = lineSubtotal * (taxRate / 100);
      const lineDiscount = lineSubtotal * (discountRate / 100);
      const totalPrice = lineSubtotal + lineTax - lineDiscount;

      subtotal += lineSubtotal;
      taxAmount += lineTax;
      discountAmount += lineDiscount;

      purchaseItems.push({
        medicineId: item.medicineId,
        quantity,
        unitPrice,
        taxRate,
        discountRate,
        totalPrice,
        batchNumber: item.batchNumber || undefined,
        manufacturingDate: item.manufacturingDate ? new Date(item.manufacturingDate) : undefined,
        expiryDate: item.expiryDate ? new Date(item.expiryDate) : undefined,
        notes: item.notes || undefined,
      });
    }

    const totalAmount = subtotal + taxAmount - discountAmount;

    const purchase = await this.prisma.purchase.create({
      data: {
        tenantId,
        purchaseOrderNumber: orderNumber,
        supplierId: dto.supplierId,
        warehouseId: dto.warehouseId,
        orderDate: new Date(),
        expectedDeliveryDate: dto.expectedDeliveryDate ? new Date(dto.expectedDeliveryDate) : undefined,
        status: 'DRAFT',
        subtotal,
        taxAmount,
        discountAmount,
        shippingAmount: 0,
        totalAmount,
        notes: dto.notes || undefined,
        createdById: userId,
        items: { create: purchaseItems },
      },
      include: {
        items: { include: { medicine: { select: { id: true, name: true, barcode: true } } } },
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
      },
    });

    this.logger.log(`Purchase order ${orderNumber} created by user ${userId}`);
    return purchase;
  }

  async update(id: string, dto: UpdatePurchaseDto, tenantId: string) {
    const purchase = await this.findById(id, tenantId);
    if (purchase.status !== 'DRAFT') {
      throw new BadRequestException('Only draft purchase orders can be updated');
    }

    const updateData: any = {};
    if (dto.expectedDeliveryDate !== undefined) {
      updateData.expectedDeliveryDate = dto.expectedDeliveryDate ? new Date(dto.expectedDeliveryDate) : null;
    }
    if (dto.notes !== undefined) updateData.notes = dto.notes;

    const updated = await this.prisma.purchase.update({
      where: { id },
      data: updateData,
      include: {
        items: { include: { medicine: { select: { id: true, name: true } } } },
        supplier: true,
        warehouse: true,
      },
    });

    this.logger.log(`Purchase order ${id} updated`);
    return updated;
  }

  async delete(id: string, tenantId: string) {
    const purchase = await this.findById(id, tenantId);
    if (purchase.status !== 'DRAFT') {
      throw new BadRequestException('Only draft purchase orders can be deleted');
    }
    await this.prisma.purchase.delete({ where: { id } });
    this.logger.log(`Purchase order ${id} soft-deleted`);
    return { message: 'Purchase order deleted successfully' };
  }

  async submitOrder(id: string, tenantId: string, userId: string) {
    const purchase = await this.findById(id, tenantId);
    if (purchase.status !== 'DRAFT') {
      throw new BadRequestException('Only draft orders can be submitted');
    }

    const updated = await this.prisma.purchase.update({
      where: { id },
      data: { status: 'PENDING', approvedById: userId, approvedAt: new Date() },
      include: {
        items: { include: { medicine: { select: { id: true, name: true } } } },
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
      },
    });

    this.logger.log(`Purchase order ${id} submitted`);
    return updated;
  }

  async receiveOrder(id: string, dto: ReceiveOrderDto, tenantId: string) {
    const purchase = await this.prisma.purchase.findUnique({
      where: { id },
      include: { items: { include: { medicine: { select: { id: true, name: true } } } } },
    });
    if (!purchase) throw new NotFoundException('Purchase order not found');

    const allowedStatuses = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'PARTIALLY_RECEIVED'];
    if (!allowedStatuses.includes(purchase.status)) {
      throw new BadRequestException(`Cannot receive order in ${purchase.status} status`);
    }

    await this.prisma.$transaction(async (tx) => {
      let allFullyReceived = true;

      for (const receivedItem of dto.items) {
        const purchaseItem = purchase.items.find((i) => i.id === receivedItem.purchaseItemId);
        if (!purchaseItem) {
          throw new BadRequestException(`Purchase item ${receivedItem.purchaseItemId} not found in this order`);
        }

        const receivedQty = Number(receivedItem.receivedQuantity);
        const previousReceived = Number(purchaseItem.receivedQuantity);
        const newReceivedQty = previousReceived + receivedQty;

        if (newReceivedQty > Number(purchaseItem.quantity)) {
          throw new BadRequestException(
            `Received quantity (${newReceivedQty}) exceeds ordered quantity (${purchaseItem.quantity}) for item ${receivedItem.purchaseItemId}`,
          );
        }

        await tx.purchaseItem.update({
          where: { id: receivedItem.purchaseItemId },
          data: {
            receivedQuantity: newReceivedQty,
            batchNumber: receivedItem.batchNumber || purchaseItem.batchNumber || undefined,
            manufacturingDate: receivedItem.manufacturingDate
              ? new Date(receivedItem.manufacturingDate)
              : purchaseItem.manufacturingDate || undefined,
            expiryDate: receivedItem.expiryDate ? new Date(receivedItem.expiryDate) : purchaseItem.expiryDate || undefined,
          },
        });

        const batchNumber =
          receivedItem.batchNumber ||
          purchaseItem.batchNumber ||
          `B-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

        let batch = await tx.batch.findFirst({
          where: { medicineId: purchaseItem.medicineId, batchNumber },
        });

        if (!batch) {
          batch = await tx.batch.create({
            data: {
              tenantId,
              medicineId: purchaseItem.medicineId,
              purchaseId: id,
              purchaseItemId: purchaseItem.id,
              batchNumber,
              manufacturingDate: receivedItem.manufacturingDate
                ? new Date(receivedItem.manufacturingDate)
                : purchaseItem.manufacturingDate || undefined,
              expiryDate: receivedItem.expiryDate
                ? new Date(receivedItem.expiryDate)
                : purchaseItem.expiryDate || undefined,
              costPricePerUnit: purchaseItem.unitPrice as Prisma.Decimal,
              quantityReceived: receivedQty,
              quantityRemaining: receivedQty,
              status: 'ACTIVE',
            },
          });
        } else {
          await tx.batch.update({
            where: { id: batch.id },
            data: {
              quantityReceived: { increment: receivedQty },
              quantityRemaining: { increment: receivedQty },
            },
          });
        }

        const existingInventory = await tx.inventory.findFirst({
          where: {
            warehouseId: purchase.warehouseId,
            medicineId: purchaseItem.medicineId,
            batchId: batch.id,
          },
        });

        if (existingInventory) {
          await tx.inventory.update({
            where: { id: existingInventory.id },
            data: { quantity: { increment: receivedQty }, lastMovementAt: new Date() },
          });
        } else {
          await tx.inventory.create({
            data: {
              tenantId,
              warehouseId: purchase.warehouseId,
              medicineId: purchaseItem.medicineId,
              batchId: batch.id,
              quantity: receivedQty,
              lastMovementAt: new Date(),
            },
          });
        }

        if (newReceivedQty < Number(purchaseItem.quantity)) {
          allFullyReceived = false;
        }
      }

      const newStatus: OrderStatus = allFullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
      await tx.purchase.update({
        where: { id },
        data: { status: newStatus, receivedDate: allFullyReceived ? new Date() : undefined },
      });
    });

    this.logger.log(`Purchase order ${id} received`);
    return this.findById(id, tenantId);
  }

  async cancelOrder(id: string, dto: CancelOrderDto, tenantId: string) {
    const purchase = await this.findById(id, tenantId);
    if (['RECEIVED', 'CANCELLED', 'RETURNED'].includes(purchase.status)) {
      throw new BadRequestException(`Cannot cancel order in ${purchase.status} status`);
    }

    const updated = await this.prisma.purchase.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        notes: purchase.notes
          ? `${purchase.notes}\n[CANCELLATION REASON]: ${dto.reason}`
          : `[CANCELLATION REASON]: ${dto.reason}`,
      },
      include: {
        items: { include: { medicine: { select: { id: true, name: true } } } },
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
      },
    });

    this.logger.log(`Purchase order ${id} cancelled: ${dto.reason}`);
    return updated;
  }

  async getPurchaseStats(tenantId: string, period?: string) {
    const now = new Date();
    let startDate: Date;
    switch (period) {
      case 'week': startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000); break;
      case 'month': startDate = new Date(now.getFullYear(), now.getMonth(), 1); break;
      case 'quarter': startDate = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1); break;
      case 'year': startDate = new Date(now.getFullYear(), 0, 1); break;
      default: startDate = new Date(now.getFullYear(), now.getMonth(), 1); break;
    }

    const where = { orderDate: { gte: startDate } };

    const [totalAgg, byStatus, bySupplier, monthlyTrend] = await Promise.all([
      this.prisma.purchase.aggregate({
        where,
        _count: true,
        _sum: { totalAmount: true, subtotal: true, taxAmount: true, discountAmount: true },
      }),
      this.prisma.purchase.groupBy({
        by: ['status'],
        where,
        _count: true,
        _sum: { totalAmount: true },
      }),
      this.prisma.purchase.groupBy({
        by: ['supplierId'],
        where,
        _count: true,
        _sum: { totalAmount: true },
      }),
      this.prisma.$queryRawUnsafe<any[]>(`
        SELECT to_char(date_trunc('month', "orderDate"), 'YYYY-MM') as month,
               COUNT(*)::int as count, COALESCE(SUM("totalAmount"), 0) as total
        FROM "Purchase"
        WHERE "tenantId" = '${tenantId}' AND "orderDate" >= '${startDate.toISOString()}' AND "deletedAt" IS NULL
        GROUP BY date_trunc('month', "orderDate") ORDER BY month
      `),
    ]);

    const supplierIds: string[] = (bySupplier as any[]).map((s) => s.supplierId);
    const suppliers = await this.prisma.supplier.findMany({
      where: { id: { in: supplierIds } },
      select: { id: true, name: true },
    });
    const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));

    const bySupplierEnriched = (bySupplier as any[]).map((s) => ({
      supplierId: s.supplierId,
      supplierName: supplierMap.get(s.supplierId) || 'Unknown',
      count: s._count,
      totalAmount: s._sum.totalAmount,
    }));

    return {
      period: period || 'month',
      startDate,
      totalPurchases: totalAgg._count,
      totalAmount: totalAgg._sum.totalAmount || 0,
      totalSubtotal: totalAgg._sum.subtotal || 0,
      totalTax: totalAgg._sum.taxAmount || 0,
      totalDiscount: totalAgg._sum.discountAmount || 0,
      byStatus: (byStatus as any[]).map((s) => ({
        status: s.status,
        count: s._count,
        totalAmount: s._sum.totalAmount,
      })),
      bySupplier: bySupplierEnriched,
      monthlyTrend,
    };
  }

  async getOrdersByStatus(status: string, _tenantId: string) {
    return this.prisma.purchase.findMany({
      where: { status: status as OrderStatus },
      include: {
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { orderDate: 'desc' },
    });
  }

  async getOrdersBySupplier(supplierId: string, _tenantId: string) {
    return this.prisma.purchase.findMany({
      where: { supplierId },
      include: {
        warehouse: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { orderDate: 'desc' },
    });
  }

  async getOrdersByDateRange(startDate: string, endDate: string, _tenantId: string) {
    return this.prisma.purchase.findMany({
      where: { orderDate: { gte: new Date(startDate), lte: new Date(endDate) } },
      include: {
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { orderDate: 'desc' },
    });
  }

  async generatePurchaseRecommendations(tenantId: string) {
    const meds = await this.prisma.medicineCatalog.findMany({
      where: { isActive: true },
      include: {
        inventories: {
          select: { id: true, quantity: true, warehouseId: true, warehouse: { select: { id: true, name: true } } },
        },
      },
    });

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentSalesItems = await this.prisma.salesItem.findMany({
      where: { sale: { saleDate: { gte: thirtyDaysAgo }, status: { in: ['COMPLETED'] } } },
      select: { medicineId: true, quantity: true },
    });

    const salesVelocity: Record<string, number> = {};
    for (const si of recentSalesItems) {
      salesVelocity[si.medicineId] = (salesVelocity[si.medicineId] || 0) + Number(si.quantity);
    }
    for (const key of Object.keys(salesVelocity)) {
      salesVelocity[key] = salesVelocity[key] / 30;
    }

    const recentPurchaseItems = await this.prisma.purchaseItem.findMany({
      where: { purchase: { orderDate: { gte: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) } } },
      select: {
        medicineId: true,
        unitPrice: true,
        purchase: { select: { supplierId: true, supplier: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const latestSupplier: Record<string, { supplierId: string; supplierName: string; unitPrice: number }> = {};
    for (const rpi of recentPurchaseItems) {
      if (!latestSupplier[rpi.medicineId]) {
        latestSupplier[rpi.medicineId] = {
          supplierId: rpi.purchase.supplierId,
          supplierName: rpi.purchase.supplier.name,
          unitPrice: Number(rpi.unitPrice),
        };
      }
    }

    const recommendations: any[] = [];
    for (const med of meds) {
      const totalStock = med.inventories.reduce(
        (sum: number, inv: { quantity: Prisma.Decimal }) => sum + Number(inv.quantity),
        0,
      );
      const reorderLevel = Number(med.reorderLevel);
      const maxStockLevel = Number(med.maxStockLevel);
      const velocity = salesVelocity[med.id] || 0;
      const supplierInfo = latestSupplier[med.id];

      if (totalStock <= reorderLevel) {
        const daysOfStock = velocity > 0 ? totalStock / velocity : 999;
        const recommendedQty = Math.ceil(
          Math.max(maxStockLevel - totalStock + velocity * 15, Number(med.reorderQuantity) || 10),
        );
        const costPrice = supplierInfo?.unitPrice || Number(med.costPrice);

        recommendations.push({
          medicineId: med.id,
          medicineName: med.name,
          genericName: med.genericName,
          barcode: med.barcode,
          currentStock: totalStock,
          reorderLevel,
          maxStockLevel,
          reorderQuantity: Number(med.reorderQuantity),
          recommendedPurchaseQty: recommendedQty,
          costPrice,
          estimatedCost: Math.round(recommendedQty * costPrice * 100) / 100,
          dailySalesVelocity: Math.round(velocity * 100) / 100,
          daysOfStock: Math.round(daysOfStock * 10) / 10,
          daysUntilStockout: velocity > 0 ? Math.floor(totalStock / velocity) : null,
          supplierId: supplierInfo?.supplierId || null,
          supplierName: supplierInfo?.supplierName || null,
          warehouses: med.inventories.map((inv: { warehouseId: string; warehouse: { name: string }; quantity: Prisma.Decimal }) => ({
            warehouseId: inv.warehouseId,
            warehouseName: inv.warehouse.name,
            quantity: Number(inv.quantity),
          })),
        });
      }
    }

    recommendations.sort((a, b) => (a.daysOfStock || 0) - (b.daysOfStock || 0));

    const groupedBySupplier: Record<string, any> = {};
    for (const rec of recommendations) {
      const supplierKey = rec.supplierName || 'Uncategorized';
      if (!groupedBySupplier[supplierKey]) {
        groupedBySupplier[supplierKey] = {
          supplierId: rec.supplierId,
          supplierName: supplierKey,
          items: [],
          totalEstimatedCost: 0,
          itemCount: 0,
        };
      }
      groupedBySupplier[supplierKey].items.push(rec);
      groupedBySupplier[supplierKey].totalEstimatedCost =
        Math.round((groupedBySupplier[supplierKey].totalEstimatedCost + rec.estimatedCost) * 100) / 100;
      groupedBySupplier[supplierKey].itemCount++;
    }

    return {
      generatedAt: new Date().toISOString(),
      totalRecommendations: recommendations.length,
      estimatedTotalCost: Math.round(recommendations.reduce((s, r) => s + r.estimatedCost, 0) * 100) / 100,
      bySupplier: Object.values(groupedBySupplier),
      allItems: recommendations,
    };
  }

  private async generateOrderNumber(tenantId: string): Promise<string> {
    const now = new Date();
    const dateStr =
      now.getFullYear().toString() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0');
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const count = await this.prisma.purchase.count({ where: { createdAt: { gte: startOfDay } } });
    const seq = String(count + 1).padStart(5, '0');
    return `PO-${dateStr}-${seq}`;
  }
}
