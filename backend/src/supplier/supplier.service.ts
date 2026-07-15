import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/types';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { SupplierQueryDto } from './dto/supplier-query.dto';
import { CreateSupplierContactDto } from './dto/create-supplier-contact.dto';
import { UpdateSupplierContactDto } from './dto/update-supplier-contact.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class SupplierService {
  private readonly logger = new Logger(SupplierService.name);

  constructor(private prisma: PrismaService) {}

  async findAll(
    tenantId: string,
    query: SupplierQueryDto,
  ): Promise<PaginatedResult<any>> {
    const { page = 1, limit = 20, search, isActive, sortBy = 'name', sortOrder = 'asc' } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.SupplierWhereInput = { tenantId };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { contactPerson: { contains: search, mode: 'insensitive' } },
        { taxId: { contains: search } },
      ];
    }
    if (isActive !== undefined) {
      where.isActive = isActive;
    }

    const orderBy: Record<string, 'asc' | 'desc'> = {};
    orderBy[sortBy] = sortOrder;

    const [data, total] = await Promise.all([
      this.prisma.supplier.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          _count: { select: { purchases: true, contacts: true } },
          contacts: { select: { id: true, name: true, phone: true, email: true, isPrimary: true } },
        },
      }),
      this.prisma.supplier.count({ where }),
    ]);

    return {
      data: data.map(this.serializeSupplier),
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

  async findById(id: string, tenantId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId },
      include: {
        contacts: true,
        purchases: {
          orderBy: { orderDate: 'desc' },
          take: 5,
          select: {
            id: true,
            purchaseOrderNumber: true,
            orderDate: true,
            status: true,
            totalAmount: true,
          },
        },
        _count: { select: { purchases: true } },
      },
    });

    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const purchaseCount = supplier._count?.purchases ?? 0;
    const { _count, ...supplierData } = supplier;

    return {
      ...this.serializeSupplier(supplierData),
      purchaseCount,
      recentPurchases: supplierData.purchases.map((p) => ({
        ...p,
        totalAmount: Number(p.totalAmount),
      })),
    };
  }

  async create(dto: CreateSupplierDto, tenantId: string) {
    const existing = await this.prisma.supplier.findFirst({
      where: {
        tenantId,
        OR: [
          { name: dto.name },
          ...(dto.code ? [{ code: dto.code }] : []),
        ],
      },
    });

    if (existing) {
      if (existing.name === dto.name) {
        throw new ConflictException('Supplier with this name already exists');
      }
      if (dto.code && existing.code === dto.code) {
        throw new ConflictException('Supplier with this code already exists');
      }
    }

    const supplier = await this.prisma.supplier.create({
      data: {
        name: dto.name,
        code: dto.code,
        contactPerson: dto.contactPerson,
        phone: dto.phone,
        email: dto.email,
        website: dto.website,
        address: dto.address,
        taxId: dto.taxId,
        paymentTerms: dto.paymentTerms,
        leadTimeDays: dto.leadTimeDays,
        isActive: dto.isActive ?? true,
        notes: dto.notes,
        metadata: dto.metadata,
        tenantId,
      },
    });

    this.logger.log(`Supplier created: ${supplier.name}`);
    return this.serializeSupplier(supplier);
  }

  async update(id: string, dto: UpdateSupplierDto, tenantId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    if (dto.name && dto.name !== supplier.name) {
      const duplicate = await this.prisma.supplier.findFirst({
        where: { tenantId, name: dto.name, id: { not: id } },
      });
      if (duplicate) {
        throw new ConflictException('Supplier with this name already exists');
      }
    }

    if (dto.code && dto.code !== supplier.code) {
      const duplicate = await this.prisma.supplier.findFirst({
        where: { tenantId, code: dto.code, id: { not: id } },
      });
      if (duplicate) {
        throw new ConflictException('Supplier with this code already exists');
      }
    }

    const updated = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.code !== undefined && { code: dto.code }),
        ...(dto.contactPerson !== undefined && { contactPerson: dto.contactPerson }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.website !== undefined && { website: dto.website }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.taxId !== undefined && { taxId: dto.taxId }),
        ...(dto.paymentTerms !== undefined && { paymentTerms: dto.paymentTerms }),
        ...(dto.leadTimeDays !== undefined && { leadTimeDays: dto.leadTimeDays }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
        ...(dto.metadata !== undefined && { metadata: dto.metadata }),
      },
    });

    this.logger.log(`Supplier updated: ${updated.name}`);
    return this.serializeSupplier(updated);
  }

  async delete(id: string, tenantId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const activePurchases = await this.prisma.purchase.count({
      where: {
        supplierId: id,
        status: { in: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'] },
      },
    });

    if (activePurchases > 0) {
      throw new BadRequestException(
        `Cannot delete supplier with ${activePurchases} active purchase orders`,
      );
    }

    await this.prisma.supplier.update({
      where: { id },
      data: { isActive: false },
    });

    this.logger.log(`Supplier soft-deleted: ${supplier.name}`);
    return { id, deleted: true };
  }

  async getSupplierStats(id: string, tenantId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const [purchaseStats, pendingOrders, lastPurchase] = await Promise.all([
      this.prisma.purchase.aggregate({
        where: { supplierId: id, tenantId },
        _count: true,
        _sum: { totalAmount: true },
      }),
      this.prisma.purchase.count({
        where: {
          supplierId: id,
          tenantId,
          status: { in: ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED'] },
        },
      }),
      this.prisma.purchase.findFirst({
        where: { supplierId: id, tenantId, status: 'RECEIVED' },
        orderBy: { orderDate: 'desc' },
        select: { orderDate: true, totalAmount: true },
      }),
    ]);

    return {
      totalPurchases: purchaseStats._count,
      totalValue: Number(purchaseStats._sum.totalAmount ?? 0),
      pendingOrders,
      lastOrderDate: lastPurchase?.orderDate ?? null,
      lastOrderAmount: lastPurchase ? Number(lastPurchase.totalAmount) : 0,
    };
  }

  async getSupplierPurchases(
    id: string,
    tenantId: string,
    page = 1,
    limit = 20,
  ) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, tenantId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const skip = (page - 1) * limit;
    const where: Prisma.PurchaseWhereInput = { supplierId: id, tenantId };

    const [data, total] = await Promise.all([
      this.prisma.purchase.findMany({
        where,
        skip,
        take: limit,
        orderBy: { orderDate: 'desc' },
        include: {
          items: { select: { quantity: true, unitPrice: true, totalPrice: true } },
          warehouse: { select: { id: true, name: true } },
        },
      }),
      this.prisma.purchase.count({ where }),
    ]);

    return {
      data: data.map((p) => ({
        ...p,
        totalAmount: Number(p.totalAmount),
        subtotal: Number(p.subtotal),
        taxAmount: Number(p.taxAmount),
        discountAmount: Number(p.discountAmount),
        shippingAmount: Number(p.shippingAmount),
        items: p.items.map((i) => ({
          ...i,
          unitPrice: Number(i.unitPrice),
          totalPrice: Number(i.totalPrice),
        })),
      })),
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

  async addContact(
    supplierId: string,
    dto: CreateSupplierContactDto,
    tenantId: string,
  ) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, tenantId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    if (dto.isPrimary) {
      await this.prisma.supplierContact.updateMany({
        where: { supplierId },
        data: { isPrimary: false },
      });
    }

    return this.prisma.supplierContact.create({
      data: { ...dto, supplierId },
    });
  }

  async updateContact(
    supplierId: string,
    contactId: string,
    dto: UpdateSupplierContactDto,
    tenantId: string,
  ) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, tenantId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const contact = await this.prisma.supplierContact.findFirst({
      where: { id: contactId, supplierId },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }

    if (dto.isPrimary) {
      await this.prisma.supplierContact.updateMany({
        where: { supplierId, id: { not: contactId } },
        data: { isPrimary: false },
      });
    }

    return this.prisma.supplierContact.update({
      where: { id: contactId },
      data: dto,
    });
  }

  async deleteContact(
    supplierId: string,
    contactId: string,
    tenantId: string,
  ) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, tenantId },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }

    const contact = await this.prisma.supplierContact.findFirst({
      where: { id: contactId, supplierId },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }

    await this.prisma.supplierContact.delete({ where: { id: contactId } });
    return { id: contactId, deleted: true };
  }

  async getActiveSuppliers(tenantId: string) {
    return this.prisma.supplier.findMany({
      where: { tenantId, isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        code: true,
        contactPerson: true,
        phone: true,
        email: true,
      },
    });
  }

  async importSuppliers(
    data: CreateSupplierDto[],
    tenantId: string,
  ) {
    const results = { created: 0, skipped: 0, errors: [] as string[] };

    for (let i = 0; i < data.length; i++) {
      try {
        const existing = await this.prisma.supplier.findFirst({
          where: { tenantId, name: data[i].name },
        });
        if (existing) {
          results.skipped++;
          continue;
        }
        await this.prisma.supplier.create({
          data: {
            name: data[i].name,
            code: data[i].code,
            contactPerson: data[i].contactPerson,
            phone: data[i].phone,
            email: data[i].email,
            website: data[i].website,
            address: data[i].address,
            taxId: data[i].taxId,
            paymentTerms: data[i].paymentTerms,
            leadTimeDays: data[i].leadTimeDays,
            isActive: data[i].isActive ?? true,
            notes: data[i].notes,
            metadata: data[i].metadata,
            tenantId,
          },
        });
        results.created++;
      } catch (error) {
        results.errors.push(`Row ${i + 1}: ${(error as Error).message}`);
      }
    }

    this.logger.log(
      `Imported ${results.created} suppliers, skipped ${results.skipped} for tenant ${tenantId}`,
    );
    return results;
  }

  private serializeSupplier(supplier: any): any {
    if (!supplier) return supplier;
    return {
      ...supplier,
      ...(supplier.leadTimeDays !== undefined && { leadTimeDays: supplier.leadTimeDays }),
    };
  }
}
