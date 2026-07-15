import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AddStockDto } from './dto/add-stock.dto';
import { UpdateStockDto } from './dto/update-stock.dto';
import { RemoveStockDto } from './dto/remove-stock.dto';
import { TransferStockDto } from './dto/transfer-stock.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { PaginatedResult } from '../common/types';
import { Prisma, BatchStatus } from '@prisma/client';

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(private prisma: PrismaService) {}

  async getStock(
    medicineId: string,
    warehouseId: string,
    tenantId: string,
  ) {
    const inventory = await this.prisma.inventory.findMany({
      where: { medicineId, warehouseId, tenantId },
      include: {
        medicine: {
          select: {
            id: true,
            name: true,
            genericName: true,
            dosageForm: true,
            strength: true,
            unitOfMeasure: true,
            minStockLevel: true,
            maxStockLevel: true,
          },
        },
        warehouse: { select: { id: true, name: true, code: true } },
        batch: {
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            manufacturingDate: true,
            costPricePerUnit: true,
            quantityReceived: true,
            quantityRemaining: true,
            status: true,
          },
        },
      },
      orderBy: { batch: { expiryDate: 'asc' } },
    });

    if (!inventory.length) {
      return {
        medicineId,
        warehouseId,
        totalQuantity: 0,
        totalReserved: 0,
        totalDamaged: 0,
        availableQuantity: 0,
        batchBreakdown: [],
      };
    }

    const totalQuantity = inventory.reduce((sum, inv) => sum + Number(inv.quantity), 0);
    const totalReserved = inventory.reduce((sum, inv) => sum + Number(inv.reservedQuantity), 0);
    const totalDamaged = inventory.reduce((sum, inv) => sum + Number(inv.damagedQuantity), 0);

    return {
      medicineId,
      warehouseId,
      medicine: inventory[0]?.medicine ?? null,
      warehouse: inventory[0]?.warehouse ?? null,
      totalQuantity,
      totalReserved,
      totalDamaged,
      availableQuantity: totalQuantity - totalReserved - totalDamaged,
      batchBreakdown: inventory.map((inv) => ({
        inventoryId: inv.id,
        batchNumber: inv.batch?.batchNumber ?? null,
        batchId: inv.batchId,
        batchStatus: inv.batch?.status ?? null,
        expiryDate: inv.batch?.expiryDate ?? null,
        manufacturingDate: inv.batch?.manufacturingDate ?? null,
        costPricePerUnit: inv.batch?.costPricePerUnit ?? 0,
        quantity: Number(inv.quantity),
        reserved: Number(inv.reservedQuantity),
        damaged: Number(inv.damagedQuantity),
      })),
    };
  }

  async getStockSummary(warehouseId: string | undefined, tenantId: string) {
    const where: any = { tenantId };
    if (warehouseId) where.warehouseId = warehouseId;

    const inventories = await this.prisma.inventory.findMany({
      where,
      include: {
        medicine: {
          select: {
            id: true,
            name: true,
            genericName: true,
            dosageForm: true,
            strength: true,
            minStockLevel: true,
            maxStockLevel: true,
            reorderLevel: true,
          },
        },
        warehouse: { select: { id: true, name: true, code: true } },
      },
    });

    const grouped = new Map<string, {
      medicineId: string;
      medicineName: string;
      genericName: string | null;
      dosageForm: string | null;
      strength: string | null;
      minStockLevel: number;
      maxStockLevel: number;
      reorderLevel: number;
      totalQuantity: number;
      totalReserved: number;
      totalDamaged: number;
      warehouseBreakdown: Record<string, { warehouseName: string; quantity: number }>;
    }>();

    for (const inv of inventories) {
      const key = inv.medicineId;
      if (!grouped.has(key)) {
        grouped.set(key, {
          medicineId: inv.medicineId,
          medicineName: inv.medicine?.name ?? 'Unknown',
          genericName: inv.medicine?.genericName ?? null,
          dosageForm: inv.medicine?.dosageForm ?? null,
          strength: inv.medicine?.strength ?? null,
          minStockLevel: Number(inv.medicine?.minStockLevel ?? 0),
          maxStockLevel: Number(inv.medicine?.maxStockLevel ?? 0),
          reorderLevel: Number(inv.medicine?.reorderLevel ?? 0),
          totalQuantity: 0,
          totalReserved: 0,
          totalDamaged: 0,
          warehouseBreakdown: {},
        });
      }

      const entry = grouped.get(key)!;
      entry.totalQuantity += Number(inv.quantity);
      entry.totalReserved += Number(inv.reservedQuantity);
      entry.totalDamaged += Number(inv.damagedQuantity);

      const whName = inv.warehouse?.name ?? 'Unknown';
      if (!entry.warehouseBreakdown[inv.warehouseId]) {
        entry.warehouseBreakdown[inv.warehouseId] = { warehouseName: whName, quantity: 0 };
      }
      entry.warehouseBreakdown[inv.warehouseId].quantity += Number(inv.quantity);
    }

    return Array.from(grouped.values()).map((entry) => ({
      ...entry,
      available: entry.totalQuantity - entry.totalReserved - entry.totalDamaged,
      isLowStock: entry.totalQuantity <= entry.minStockLevel,
      needsReorder: entry.totalQuantity <= entry.reorderLevel,
    }));
  }

  async getAllStocks(
    query: InventoryQueryDto,
    tenantId: string,
  ): Promise<PaginatedResult<any>> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.InventoryWhereInput = { tenantId };

    if (query.medicineId) where.medicineId = query.medicineId;
    if (query.warehouseId) where.warehouseId = query.warehouseId;

    if (query.batchNumber) {
      where.batch = { batchNumber: query.batchNumber };
    }

    if (query.category) {
      where.medicine = { ...(where.medicine as any || {}), categoryId: query.category };
    }

    if (query.isExpired || query.expiryDays) {
      const now = new Date();
      const future = query.expiryDays
        ? new Date(now.getTime() + query.expiryDays * 24 * 60 * 60 * 1000)
        : now;

      where.batch = {
        ...(where.batch as any || {}),
        expiryDate: query.isExpired
          ? { lt: now }
          : { gte: now, lte: future },
      };
    }

    const allowedSortFields = [
      'quantity',
      'reservedQuantity',
      'updatedAt',
      'createdAt',
    ];
    const sortBy = allowedSortFields.includes(query.sortBy ?? 'updatedAt')
      ? (query.sortBy ?? 'updatedAt')
      : 'updatedAt';
    const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

    const [data, total] = await Promise.all([
      this.prisma.inventory.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          medicine: {
            select: {
              id: true,
              name: true,
              genericName: true,
              dosageForm: true,
              strength: true,
              unitOfMeasure: true,
              minStockLevel: true,
              maxStockLevel: true,
              sellingPrice: true,
              mrp: true,
            },
          },
          warehouse: { select: { id: true, name: true, code: true } },
          batch: {
            select: {
              id: true,
              batchNumber: true,
              expiryDate: true,
              costPricePerUnit: true,
              status: true,
            },
          },
        },
      }),
      this.prisma.inventory.count({ where }),
    ]);

    let filteredData = data;
    if (query.isLowStock) {
      filteredData = data.filter(
        (item) =>
          Number(item.quantity) <=
          (item.medicine?.minStockLevel
            ? Number(item.medicine.minStockLevel)
            : 0),
      );
    }

    return {
      data: filteredData,
      meta: {
        total: query.isLowStock ? filteredData.length : total,
        page,
        limit,
        totalPages: Math.ceil(
          (query.isLowStock ? filteredData.length : total) / limit,
        ),
        hasNextPage:
          page < Math.ceil((query.isLowStock ? filteredData.length : total) / limit),
        hasPreviousPage: page > 1,
      },
    };
  }

  async addStock(dto: AddStockDto, tenantId: string) {
    const medicine = await this.prisma.medicineCatalog.findFirst({
      where: { id: dto.medicineId, tenantId, deletedAt: null },
    });
    if (!medicine) throw new NotFoundException('Medicine not found');

    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: dto.warehouseId, tenantId },
    });
    if (!warehouse) throw new NotFoundException('Warehouse not found');

    let batch = await this.prisma.batch.findFirst({
      where: {
        medicineId: dto.medicineId,
        batchNumber: dto.batchNumber,
        tenantId,
      },
    });

    if (!batch) {
      batch = await this.prisma.batch.create({
        data: {
          medicine: { connect: { id: dto.medicineId } },
          batchNumber: dto.batchNumber,
          manufacturingDate: dto.manufacturingDate
            ? new Date(dto.manufacturingDate)
            : undefined,
          expiryDate: new Date(dto.expiryDate),
          costPricePerUnit: dto.costPrice,
          quantityReceived: dto.quantity,
          quantityRemaining: dto.quantity,
          status: BatchStatus.ACTIVE,
          tenant: { connect: { id: tenantId } },
        },
      });
    } else {
      batch = await this.prisma.batch.update({
        where: { id: batch.id },
        data: {
          quantityReceived: { increment: dto.quantity },
          quantityRemaining: { increment: dto.quantity },
          costPricePerUnit: dto.costPrice,
          expiryDate: new Date(dto.expiryDate),
          status: BatchStatus.ACTIVE,
        },
      });
    }

    const inventory = await this.prisma.inventory.upsert({
      where: {
        warehouseId_medicineId_batchId: {
          warehouseId: dto.warehouseId,
          medicineId: dto.medicineId,
          batchId: batch.id,
        },
      },
      create: {
        warehouse: { connect: { id: dto.warehouseId } },
        medicine: { connect: { id: dto.medicineId } },
        batch: { connect: { id: batch.id } },
        quantity: dto.quantity,
        location: dto.location,
        lastMovementAt: new Date(),
        tenant: { connect: { id: tenantId } },
      },
      update: {
        quantity: { increment: dto.quantity },
        location: dto.location ?? undefined,
        lastMovementAt: new Date(),
      },
    });

    if (dto.sellingPrice !== undefined || dto.mrp !== undefined) {
      const updateMed: Prisma.MedicineCatalogUpdateInput = {};
      if (dto.sellingPrice !== undefined) updateMed.sellingPrice = dto.sellingPrice;
      if (dto.mrp !== undefined) updateMed.mrp = dto.mrp;
      if (Object.keys(updateMed).length > 0) {
        await this.prisma.medicineCatalog.update({
          where: { id: dto.medicineId },
          data: updateMed,
        });
      }
    }

    this.logger.log(
      `Stock added: ${dto.quantity} of ${medicine.name} (batch ${dto.batchNumber}) to ${warehouse.name}`,
    );

    return {
      inventory,
      batch,
      medicine: { id: medicine.id, name: medicine.name },
      warehouse: { id: warehouse.id, name: warehouse.name },
    };
  }

  async updateStock(id: string, dto: UpdateStockDto, tenantId: string) {
    const inventory = await this.prisma.inventory.findFirst({
      where: { id, tenantId },
    });

    if (!inventory) {
      throw new NotFoundException('Inventory record not found');
    }

    if (dto.location !== undefined) {
      await this.prisma.inventory.update({
        where: { id },
        data: {
          location: dto.location,
          lastMovementAt: new Date(),
        },
      });
    }

    const medUpdate: Prisma.MedicineCatalogUpdateInput = {};
    if (dto.costPrice !== undefined) medUpdate.costPrice = dto.costPrice;
    if (dto.sellingPrice !== undefined) medUpdate.sellingPrice = dto.sellingPrice;
    if (dto.mrp !== undefined) medUpdate.mrp = dto.mrp;
    if (dto.minStockLevel !== undefined) medUpdate.minStockLevel = dto.minStockLevel;
    if (dto.maxStockLevel !== undefined) medUpdate.maxStockLevel = dto.maxStockLevel;

    if (Object.keys(medUpdate).length > 0) {
      await this.prisma.medicineCatalog.update({
        where: { id: inventory.medicineId },
        data: medUpdate,
      });
    }

    return this.prisma.inventory.findFirst({
      where: { id, tenantId },
      include: {
        medicine: {
          select: {
            id: true,
            name: true,
            costPrice: true,
            sellingPrice: true,
            mrp: true,
            minStockLevel: true,
            maxStockLevel: true,
          },
        },
        warehouse: { select: { id: true, name: true } },
        batch: { select: { id: true, batchNumber: true, expiryDate: true } },
      },
    });
  }

  async removeStock(
    inventoryId: string,
    dto: RemoveStockDto,
    tenantId: string,
  ) {
    const inventory = await this.prisma.inventory.findFirst({
      where: { id: inventoryId, tenantId },
      include: {
        medicine: { select: { id: true, name: true, minStockLevel: true } },
        batch: { select: { id: true } },
      },
    });

    if (!inventory) {
      throw new NotFoundException('Inventory record not found');
    }

    if (Number(inventory.quantity) < dto.quantity) {
      throw new BadRequestException(
        `Insufficient stock. Available: ${inventory.quantity}, requested: ${dto.quantity}`,
      );
    }

    const newQuantity = Number(inventory.quantity) - dto.quantity;

    await this.prisma.inventory.update({
      where: { id: inventoryId },
      data: {
        quantity: newQuantity,
        lastMovementAt: new Date(),
      },
    });

    if (inventory.batch) {
      await this.prisma.batch.update({
        where: { id: inventory.batch.id },
        data: {
          quantityRemaining: { decrement: dto.quantity },
          status: newQuantity <= 0 ? BatchStatus.DEPLETED : undefined,
        },
      });
    }

    const isLowStock =
      newQuantity <= Number(inventory.medicine?.minStockLevel ?? 0);

    if (isLowStock) {
      this.logger.warn(
        `Low stock alert: ${inventory.medicine?.name} (${inventoryId}) now at ${newQuantity}, min=${inventory.medicine?.minStockLevel}`,
      );
    }

    return {
      inventoryId,
      previousQuantity: Number(inventory.quantity),
      quantityRemoved: dto.quantity,
      newQuantity,
      reason: dto.reason ?? 'Manual removal',
      isLowStock,
    };
  }

  async getLowStock(warehouseId: string | undefined, tenantId: string) {
    const where: any = { tenantId };
    if (warehouseId) where.warehouseId = warehouseId;

    const inventories = await this.prisma.inventory.findMany({
      where,
      include: {
        medicine: {
          select: {
            id: true,
            name: true,
            genericName: true,
            minStockLevel: true,
            maxStockLevel: true,
            reorderLevel: true,
            reorderQuantity: true,
          },
        },
        warehouse: { select: { id: true, name: true, code: true } },
        batch: {
          select: { id: true, batchNumber: true, expiryDate: true, status: true },
        },
      },
    });

    return inventories
      .filter(
        (inv) =>
          Number(inv.quantity) <=
          (inv.medicine?.minStockLevel ? Number(inv.medicine.minStockLevel) : 0),
      )
      .map((inv) => ({
        inventoryId: inv.id,
        medicineId: inv.medicineId,
        medicineName: inv.medicine?.name ?? 'Unknown',
        genericName: inv.medicine?.genericName ?? null,
        warehouseId: inv.warehouseId,
        warehouseName: inv.warehouse?.name ?? 'Unknown',
        currentQuantity: Number(inv.quantity),
        minStockLevel: Number(inv.medicine?.minStockLevel ?? 0),
        reorderLevel: Number(inv.medicine?.reorderLevel ?? 0),
        reorderQuantity: Number(inv.medicine?.reorderQuantity ?? 0),
        shortfall: Number(inv.medicine?.minStockLevel ?? 0) - Number(inv.quantity),
        batchNumber: inv.batch?.batchNumber ?? null,
        expiryDate: inv.batch?.expiryDate ?? null,
      }));
  }

  async getExpiringStock(
    days: number,
    warehouseId: string | undefined,
    tenantId: string,
  ) {
    const now = new Date();
    const future = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    const where: any = {
      tenantId,
      batch: {
        expiryDate: { gte: now, lte: future },
        status: BatchStatus.ACTIVE,
      },
    };
    if (warehouseId) where.warehouseId = warehouseId;

    const inventories = await this.prisma.inventory.findMany({
      where,
      include: {
        medicine: {
          select: {
            id: true,
            name: true,
            genericName: true,
            dosageForm: true,
            strength: true,
          },
        },
        warehouse: { select: { id: true, name: true, code: true } },
        batch: {
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            costPricePerUnit: true,
          },
        },
      },
      orderBy: { batch: { expiryDate: 'asc' } },
    });

    return inventories.map((inv) => ({
      inventoryId: inv.id,
      medicineId: inv.medicineId,
      medicineName: inv.medicine?.name ?? 'Unknown',
      genericName: inv.medicine?.genericName,
      warehouseId: inv.warehouseId,
      warehouseName: inv.warehouse?.name ?? 'Unknown',
      batchNumber: inv.batch?.batchNumber ?? null,
      batchId: inv.batchId,
      expiryDate: inv.batch?.expiryDate ?? null,
      quantity: Number(inv.quantity),
      costPricePerUnit: inv.batch?.costPricePerUnit ?? 0,
      totalValue: Number(inv.quantity) * Number(inv.batch?.costPricePerUnit ?? 0),
      daysUntilExpiry: inv.batch?.expiryDate
        ? Math.ceil(
            (new Date(inv.batch.expiryDate).getTime() - now.getTime()) /
              (1000 * 60 * 60 * 24),
          )
        : null,
    }));
  }

  async getExpiredStock(warehouseId: string | undefined, tenantId: string) {
    const now = new Date();

    const where: any = {
      tenantId,
      batch: { expiryDate: { lt: now } },
      quantity: { gt: 0 },
    };
    if (warehouseId) where.warehouseId = warehouseId;

    const inventories = await this.prisma.inventory.findMany({
      where,
      include: {
        medicine: {
          select: { id: true, name: true, genericName: true },
        },
        warehouse: { select: { id: true, name: true, code: true } },
        batch: {
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            costPricePerUnit: true,
          },
        },
      },
      orderBy: { batch: { expiryDate: 'asc' } },
    });

    return inventories.map((inv) => ({
      inventoryId: inv.id,
      medicineId: inv.medicineId,
      medicineName: inv.medicine?.name ?? 'Unknown',
      warehouseId: inv.warehouseId,
      warehouseName: inv.warehouse?.name ?? 'Unknown',
      batchNumber: inv.batch?.batchNumber ?? null,
      expiryDate: inv.batch?.expiryDate ?? null,
      quantity: Number(inv.quantity),
      costPricePerUnit: inv.batch?.costPricePerUnit ?? 0,
      totalValue: Number(inv.quantity) * Number(inv.batch?.costPricePerUnit ?? 0),
      daysSinceExpiry: inv.batch?.expiryDate
        ? Math.ceil(
            (now.getTime() - new Date(inv.batch.expiryDate).getTime()) /
              (1000 * 60 * 60 * 24),
          )
        : null,
    }));
  }

  async getBatchDetails(batchNumber: string, tenantId: string) {
    const batch = await this.prisma.batch.findFirst({
      where: { batchNumber, tenantId },
      include: {
        medicine: {
          select: {
            id: true,
            name: true,
            genericName: true,
            dosageForm: true,
            strength: true,
            minStockLevel: true,
            maxStockLevel: true,
          },
        },
        inventories: {
          include: {
            warehouse: { select: { id: true, name: true, code: true } },
          },
        },
        purchase: {
          select: {
            id: true,
            purchaseOrderNumber: true,
            orderDate: true,
            status: true,
            supplier: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found');
    }

    const totalAcrossWarehouses = batch.inventories.reduce(
      (sum, inv) => sum + Number(inv.quantity),
      0,
    );

    return {
      ...batch,
      totalQuantityAcrossWarehouses: totalAcrossWarehouses,
      warehouseBreakdown: batch.inventories.map((inv) => ({
        warehouseId: inv.warehouseId,
        warehouseName: inv.warehouse?.name ?? 'Unknown',
        quantity: Number(inv.quantity),
        reserved: Number(inv.reservedQuantity),
        damaged: Number(inv.damagedQuantity),
      })),
    };
  }

  async transferStock(dto: TransferStockDto, tenantId: string) {
    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BadRequestException(
        'Source and destination warehouses must be different',
      );
    }

    const [fromWarehouse, toWarehouse] = await Promise.all([
      this.prisma.warehouse.findFirst({
        where: { id: dto.fromWarehouseId, tenantId },
      }),
      this.prisma.warehouse.findFirst({
        where: { id: dto.toWarehouseId, tenantId },
      }),
    ]);

    if (!fromWarehouse) throw new NotFoundException('Source warehouse not found');
    if (!toWarehouse) throw new NotFoundException('Destination warehouse not found');

    const sourceInventoryWhere: any = {
      medicineId: dto.medicineId,
      warehouseId: dto.fromWarehouseId,
      tenantId,
    };

    let sourceBatchId: string | undefined;
    if (dto.batchNumber) {
      const batch = await this.prisma.batch.findFirst({
        where: { batchNumber: dto.batchNumber, medicineId: dto.medicineId, tenantId },
      });
      if (batch) {
        sourceBatchId = batch.id;
        sourceInventoryWhere.batchId = batch.id;
      }
    }

    const sourceInventories = await this.prisma.inventory.findMany({
      where: sourceInventoryWhere,
      include: { batch: true },
    });

    if (!sourceInventories.length) {
      throw new NotFoundException('No inventory found at source warehouse');
    }

    const availableQuantity = sourceInventories.reduce(
      (sum, inv) => sum + Number(inv.quantity),
      0,
    );

    if (availableQuantity < dto.quantity) {
      throw new BadRequestException(
        `Insufficient stock. Available: ${availableQuantity}, requested: ${dto.quantity}`,
      );
    }

    const transferNumber = `TRF-${Date.now().toString(36).toUpperCase()}`;

    const transfer = await this.prisma.stockTransfer.create({
      data: {
        transferNumber,
        fromWarehouse: { connect: { id: dto.fromWarehouseId } },
        toWarehouse: { connect: { id: dto.toWarehouseId } },
        status: 'DRAFT',
        notes: dto.notes,
        tenant: { connect: { id: tenantId } },
        createdBy: { connect: { id: 'SYSTEM' } },
      },
    });

    const items = [];
    let remainingToTransfer = dto.quantity;

    for (const sourceInv of sourceInventories) {
      if (remainingToTransfer <= 0) break;

      const transferQty = Math.min(remainingToTransfer, Number(sourceInv.quantity));

      await this.prisma.inventory.update({
        where: { id: sourceInv.id },
        data: {
          quantity: { decrement: transferQty },
          lastMovementAt: new Date(),
        },
      });

      if (sourceInv.batchId) {
        await this.prisma.batch.update({
          where: { id: sourceInv.batchId },
          data: { quantityRemaining: { decrement: transferQty } },
        });
      }

      let targetBatchId = sourceInv.batchId;
      const targetInventory = await this.prisma.inventory.upsert({
        where: {
          warehouseId_medicineId_batchId: {
            warehouseId: dto.toWarehouseId,
            medicineId: dto.medicineId,
            batchId: targetBatchId ?? 'no-batch',
          },
        },
        create: {
          warehouse: { connect: { id: dto.toWarehouseId } },
          medicine: { connect: { id: dto.medicineId } },
          ...(targetBatchId
            ? { batch: { connect: { id: targetBatchId } } }
            : {}),
          quantity: transferQty,
          tenant: { connect: { id: tenantId } },
          lastMovementAt: new Date(),
        },
        update: {
          quantity: { increment: transferQty },
          lastMovementAt: new Date(),
        },
      });

      await this.prisma.stockTransferItem.create({
        data: {
          transfer: { connect: { id: transfer.id } },
          medicine: { connect: { id: dto.medicineId } },
          ...(sourceInv.batchId
            ? { batch: { connect: { id: sourceInv.batchId } } }
            : {}),
          quantity: transferQty,
          notes: dto.notes,
        },
      });

      items.push({
        sourceInventoryId: sourceInv.id,
        targetInventoryId: targetInventory.id,
        batchNumber: sourceInv.batch?.batchNumber ?? null,
        batchId: sourceInv.batchId,
        quantity: transferQty,
      });

      remainingToTransfer -= transferQty;
    }

    await this.prisma.stockTransfer.update({
      where: { id: transfer.id },
      data: {
        status: 'RECEIVED',
        shippedDate: new Date(),
        receivedDate: new Date(),
      },
    });

    this.logger.log(
      `Stock transferred: ${dto.quantity} units from ${fromWarehouse.name} to ${toWarehouse.name}`,
    );

    return {
      transferId: transfer.id,
      transferNumber,
      fromWarehouse: { id: fromWarehouse.id, name: fromWarehouse.name },
      toWarehouse: { id: toWarehouse.id, name: toWarehouse.name },
      medicineId: dto.medicineId,
      totalQuantity: dto.quantity,
      remaining: remainingToTransfer,
      items,
    };
  }

  async getStockValue(warehouseId: string | undefined, tenantId: string) {
    const where: any = { tenantId };
    if (warehouseId) where.warehouseId = warehouseId;

    const inventories = await this.prisma.inventory.findMany({
      where,
      include: {
        batch: { select: { costPricePerUnit: true } },
        medicine: {
          select: { id: true, name: true, costPrice: true, sellingPrice: true },
        },
        warehouse: { select: { id: true, name: true } },
      },
    });

    let totalCostValue = 0;
    let totalSellingValue = 0;
    const byWarehouse = new Map<string, { name: string; costValue: number; sellingValue: number }>();

    for (const inv of inventories) {
      const costPrice = Number(inv.batch?.costPricePerUnit ?? inv.medicine?.costPrice ?? 0);
      const sellingPrice = Number(inv.medicine?.sellingPrice ?? 0);
      const qty = Number(inv.quantity);

      const costVal = qty * costPrice;
      const sellVal = qty * sellingPrice;

      totalCostValue += costVal;
      totalSellingValue += sellVal;

      const whKey = inv.warehouseId;
      if (!byWarehouse.has(whKey)) {
        byWarehouse.set(whKey, { name: inv.warehouse?.name ?? 'Unknown', costValue: 0, sellingValue: 0 });
      }
      const whEntry = byWarehouse.get(whKey)!;
      whEntry.costValue += costVal;
      whEntry.sellingValue += sellVal;
    }

    return {
      totalCostValue: Math.round(totalCostValue * 100) / 100,
      totalSellingValue: Math.round(totalSellingValue * 100) / 100,
      potentialProfit: Math.round((totalSellingValue - totalCostValue) * 100) / 100,
      byWarehouse: Array.from(byWarehouse.entries()).map(([id, val]) => ({
        warehouseId: id,
        warehouseName: val.name,
        costValue: Math.round(val.costValue * 100) / 100,
        sellingValue: Math.round(val.sellingValue * 100) / 100,
      })),
    };
  }

  async getStockMovements(query: { page?: number; limit?: number }, tenantId: string) {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 50;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };

    const [transfers, items, totalTransfers] = await Promise.all([
      this.prisma.stockTransfer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          fromWarehouse: { select: { id: true, name: true } },
          toWarehouse: { select: { id: true, name: true } },
          items: {
            include: {
              medicine: { select: { id: true, name: true } },
              batch: { select: { id: true, batchNumber: true } },
            },
          },
        },
      }),
      this.prisma.stockTransferItem.findMany({
        where: { transfer: { tenantId } },
        take: limit * 5,
        orderBy: { createdAt: 'desc' },
        include: {
          medicine: { select: { id: true, name: true } },
          batch: { select: { batchNumber: true } },
          transfer: {
            select: {
              id: true,
              transferNumber: true,
              fromWarehouseId: true,
              toWarehouseId: true,
              status: true,
            },
          },
        },
      }),
      this.prisma.stockTransfer.count({ where }),
    ]);

    return {
      data: transfers,
      recentItems: items,
      meta: {
        total: totalTransfers,
        page,
        limit,
        totalPages: Math.ceil(totalTransfers / limit),
      },
    };
  }

  async getFefoFifoItems(
    medicineId: string,
    warehouseId: string,
    strategy: 'FEFO' | 'FIFO',
    tenantId: string,
  ) {
    const orderBy =
      strategy === 'FEFO'
        ? { batch: { expiryDate: 'asc' as const } }
        : { batch: { createdAt: 'asc' as const } };

    const items = await this.prisma.inventory.findMany({
      where: {
        medicineId,
        warehouseId,
        tenantId,
        quantity: { gt: 0 },
        batch: { status: BatchStatus.ACTIVE },
      },
      orderBy,
      include: {
        batch: {
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            manufacturingDate: true,
            costPricePerUnit: true,
            createdAt: true,
          },
        },
      },
    });

    return {
      strategy,
      medicineId,
      warehouseId,
      items: items.map((inv) => ({
        inventoryId: inv.id,
        quantity: Number(inv.quantity),
        batchNumber: inv.batch?.batchNumber ?? null,
        batchId: inv.batchId,
        expiryDate: inv.batch?.expiryDate ?? null,
        manufacturingDate: inv.batch?.manufacturingDate ?? null,
        costPricePerUnit: inv.batch?.costPricePerUnit ?? 0,
        batchCreatedAt: inv.batch?.createdAt ?? null,
      })),
    };
  }

  async checkStockAvailability(
    medicineId: string,
    warehouseId: string,
    quantity: number,
    tenantId: string,
  ) {
    const inventory = await this.prisma.inventory.findMany({
      where: { medicineId, warehouseId, tenantId },
    });

    const totalQuantity = inventory.reduce(
      (sum, inv) => sum + Number(inv.quantity),
      0,
    );
    const totalReserved = inventory.reduce(
      (sum, inv) => sum + Number(inv.reservedQuantity),
      0,
    );
    const available = totalQuantity - totalReserved;

    return {
      medicineId,
      warehouseId,
      requestedQuantity: quantity,
      totalQuantity,
      totalReserved,
      availableQuantity: available,
      isAvailable: available >= quantity,
      shortfall: Math.max(0, quantity - available),
    };
  }

  async reserveStock(
    medicineId: string,
    warehouseId: string,
    quantity: number,
    purpose: string,
    tenantId: string,
  ) {
    const inventory = await this.prisma.inventory.findMany({
      where: { medicineId, warehouseId, tenantId },
      orderBy: { batch: { expiryDate: 'asc' } },
      include: { batch: { select: { id: true, batchNumber: true, expiryDate: true } } },
    });

    const totalAvailable = inventory.reduce(
      (sum, inv) => sum + Number(inv.quantity) - Number(inv.reservedQuantity),
      0,
    );

    if (totalAvailable < quantity) {
      throw new BadRequestException(
        `Insufficient stock to reserve. Available: ${totalAvailable}, requested: ${quantity}`,
      );
    }

    const reservations = [];
    let remainingToReserve = quantity;

    for (const inv of inventory) {
      if (remainingToReserve <= 0) break;

      const availableInSlot =
        Number(inv.quantity) - Number(inv.reservedQuantity);
      if (availableInSlot <= 0) continue;

      const toReserve = Math.min(remainingToReserve, availableInSlot);

      await this.prisma.inventory.update({
        where: { id: inv.id },
        data: { reservedQuantity: { increment: toReserve } },
      });

      reservations.push({
        inventoryId: inv.id,
        batchNumber: inv.batch?.batchNumber ?? null,
        batchId: inv.batchId,
        quantity: toReserve,
        expiryDate: inv.batch?.expiryDate ?? null,
      });

      remainingToReserve -= toReserve;
    }

    return {
      medicineId,
      warehouseId,
      reservedQuantity: quantity,
      purpose,
      reservations,
      reservationId: `RES-${Date.now().toString(36).toUpperCase()}`,
    };
  }
}
