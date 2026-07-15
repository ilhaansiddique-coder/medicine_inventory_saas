import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PaginatedResult } from '../common/types';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { Prisma } from '@prisma/client';

@Injectable()
export class CustomerService {
  private readonly logger = new Logger(CustomerService.name);

  constructor(private prisma: PrismaService) {}

  async findAll(
    tenantId: string,
    query: CustomerQueryDto,
  ): Promise<PaginatedResult<any>> {
    const { page = 1, limit = 20, search, isActive, sortBy = 'firstName', sortOrder = 'asc' } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = { tenantId };

    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { nationalId: { contains: search } },
        { insuranceId: { contains: search } },
      ];
    }
    if (isActive !== undefined) {
      where.isActive = isActive;
    }

    const orderBy: Prisma.CustomerOrderByWithRelationInput = {};
    orderBy[sortBy] = sortOrder;

    const [data, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          _count: { select: { sales: true, contacts: true } },
        },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      data: data.map(this.serializeCustomer),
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
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
      include: {
        contacts: true,
        sales: {
          orderBy: { saleDate: 'desc' },
          take: 10,
          select: {
            id: true,
            invoiceNumber: true,
            saleDate: true,
            status: true,
            totalAmount: true,
            balanceDue: true,
          },
        },
        _count: { select: { sales: true } },
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const saleCount = customer._count?.sales ?? 0;

    const saleAgg = await this.prisma.sale.aggregate({
      where: {
        customerId: id,
        tenantId,
        status: { in: ['COMPLETED'] },
      },
      _sum: { totalAmount: true },
      _count: true,
      _avg: { totalAmount: true },
    });

    const lastPurchase = await this.prisma.sale.findFirst({
      where: { customerId: id, tenantId, status: 'COMPLETED' },
      orderBy: { saleDate: 'desc' },
      select: { saleDate: true, totalAmount: true },
    });

    const { _count, ...customerData } = customer;

    return {
      ...this.serializeCustomer(customerData),
      purchaseCount: saleCount,
      totalSpent: Number(saleAgg._sum.totalAmount ?? 0),
      totalPurchases: saleAgg._count,
      averageOrderValue: Number(saleAgg._avg.totalAmount ?? 0),
      lastPurchase: lastPurchase
        ? { date: lastPurchase.saleDate, amount: Number(lastPurchase.totalAmount) }
        : null,
      recentSales: customerData.sales.map((s) => ({
        ...s,
        totalAmount: Number(s.totalAmount),
        balanceDue: Number(s.balanceDue),
      })),
    };
  }

  async create(dto: CreateCustomerDto, tenantId: string) {
    if (dto.email) {
      const existing = await this.prisma.customer.findUnique({
        where: { tenantId_email: { tenantId, email: dto.email } },
      });
      if (existing) {
        throw new ConflictException('Customer with this email already exists');
      }
    }

    if (dto.phone) {
      const existing = await this.prisma.customer.findUnique({
        where: { tenantId_phone: { tenantId, phone: dto.phone } },
      });
      if (existing) {
        throw new ConflictException('Customer with this phone already exists');
      }
    }

    const customer = await this.prisma.customer.create({
      data: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email,
        phone: dto.phone,
        gender: dto.gender,
        dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : undefined,
        address: dto.address,
        nationalId: dto.nationalId,
        insuranceProvider: dto.insuranceProvider,
        insuranceId: dto.insuranceId,
        isActive: dto.isActive ?? true,
        notes: dto.notes,
        metadata: dto.metadata,
        tenantId,
      },
    });

    this.logger.log(`Customer created: ${customer.firstName} ${customer.lastName ?? ''}`);
    return this.serializeCustomer(customer);
  }

  async update(id: string, dto: UpdateCustomerDto, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    if (dto.email && dto.email !== customer.email) {
      const duplicate = await this.prisma.customer.findFirst({
        where: { tenantId, email: dto.email, id: { not: id } },
      });
      if (duplicate) {
        throw new ConflictException('Customer with this email already exists');
      }
    }

    if (dto.phone && dto.phone !== customer.phone) {
      const duplicate = await this.prisma.customer.findFirst({
        where: { tenantId, phone: dto.phone, id: { not: id } },
      });
      if (duplicate) {
        throw new ConflictException('Customer with this phone already exists');
      }
    }

    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.firstName !== undefined && { firstName: dto.firstName }),
        ...(dto.lastName !== undefined && { lastName: dto.lastName }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.gender !== undefined && { gender: dto.gender }),
        ...(dto.dateOfBirth !== undefined && { dateOfBirth: new Date(dto.dateOfBirth) }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.nationalId !== undefined && { nationalId: dto.nationalId }),
        ...(dto.insuranceProvider !== undefined && { insuranceProvider: dto.insuranceProvider }),
        ...(dto.insuranceId !== undefined && { insuranceId: dto.insuranceId }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
        ...(dto.metadata !== undefined && { metadata: dto.metadata }),
      },
    });

    this.logger.log(`Customer updated: ${updated.firstName} ${updated.lastName ?? ''}`);
    return this.serializeCustomer(updated);
  }

  async delete(id: string, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const pendingSales = await this.prisma.sale.count({
      where: {
        customerId: id,
        status: { in: ['DRAFT'] },
      },
    });

    if (pendingSales > 0) {
      await this.prisma.sale.updateMany({
        where: { customerId: id, status: 'DRAFT' },
        data: { customerId: null },
      });
    }

    await this.prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });

    this.logger.log(`Customer soft-deleted: ${customer.firstName} ${customer.lastName ?? ''}`);
    return { id, deleted: true };
  }

  async searchCustomers(search: string, tenantId: string) {
    if (!search || search.length < 2) {
      return [];
    }

    return this.prisma.customer.findMany({
      where: {
        tenantId,
        isActive: true,
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search } },
          { nationalId: { contains: search } },
        ],
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
      },
      take: 20,
      orderBy: { firstName: 'asc' },
    });
  }

  async getCustomerStats(id: string, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const [salesAgg, firstPurchase, visitsByMonth] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { customerId: id, tenantId, status: 'COMPLETED' },
        _sum: { totalAmount: true },
        _count: true,
        _avg: { totalAmount: true },
      }),
      this.prisma.sale.findFirst({
        where: { customerId: id, tenantId },
        orderBy: { saleDate: 'asc' },
        select: { saleDate: true },
      }),
      this.prisma.sale.groupBy({
        by: ['saleDate'],
        where: { customerId: id, tenantId, status: 'COMPLETED' },
        _count: true,
      }),
    ]);

    const daysBetween =
      firstPurchase && visitsByMonth.length > 0
        ? Math.ceil(
            (Date.now() - new Date(firstPurchase.saleDate).getTime()) /
              (1000 * 60 * 60 * 24 * (visitsByMonth.length || 1)),
          )
        : 0;

    return {
      totalPurchases: salesAgg._count,
      totalSpent: Number(salesAgg._sum.totalAmount ?? 0),
      averageOrderValue: Number(salesAgg._avg.totalAmount ?? 0),
      firstPurchaseDate: firstPurchase?.saleDate ?? null,
      visitFrequency: daysBetween > 0 ? `${daysBetween} days` : 'N/A',
      visitsThisYear: visitsByMonth.length,
    };
  }

  async getCustomerPurchases(
    id: string,
    tenantId: string,
    page = 1,
    limit = 20,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const skip = (page - 1) * limit;
    const where: Prisma.SaleWhereInput = { customerId: id, tenantId };

    const [data, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        skip,
        take: limit,
        orderBy: { saleDate: 'desc' },
        include: {
          items: {
            select: {
              quantity: true,
              unitPrice: true,
              totalPrice: true,
              medicine: { select: { id: true, name: true } },
            },
          },
          branch: { select: { id: true, name: true } },
        },
      }),
      this.prisma.sale.count({ where }),
    ]);

    return {
      data: data.map((s) => ({
        ...s,
        totalAmount: Number(s.totalAmount),
        subtotal: Number(s.subtotal),
        taxAmount: Number(s.taxAmount),
        discountAmount: Number(s.discountAmount),
        amountPaid: Number(s.amountPaid),
        balanceDue: Number(s.balanceDue),
        items: s.items.map((i) => ({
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

  async getTopCustomers(tenantId: string, limit = 10) {
    const topCustomers = await this.prisma.sale.groupBy({
      by: ['customerId'],
      where: {
        tenantId,
        status: 'COMPLETED',
        customerId: { not: null },
      },
      _sum: { totalAmount: true },
      _count: true,
      orderBy: { _sum: { totalAmount: 'desc' } },
      take: limit,
    });

    const customerIds = topCustomers.map((c) => c.customerId).filter(Boolean) as string[];
    const customers = await this.prisma.customer.findMany({
      where: { id: { in: customerIds }, tenantId },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true },
    });

    const customerMap = new Map(customers.map((c) => [c.id, c]));

    return topCustomers.map((entry) => {
      const customer = customerMap.get(entry.customerId!);
      return {
        ...(customer || {}),
        totalSpent: Number(entry._sum.totalAmount ?? 0),
        totalPurchases: entry._count,
        customerId: entry.customerId,
      };
    });
  }

  async importCustomers(
    data: CreateCustomerDto[],
    tenantId: string,
  ) {
    const results = { created: 0, skipped: 0, errors: [] as string[] };

    for (let i = 0; i < data.length; i++) {
      try {
        if (data[i].email) {
          const existing = await this.prisma.customer.findFirst({
            where: { tenantId, email: data[i].email },
          });
          if (existing) {
            results.skipped++;
            continue;
          }
        }

        await this.prisma.customer.create({
          data: {
            firstName: data[i].firstName,
            lastName: data[i].lastName,
            email: data[i].email,
            phone: data[i].phone,
            gender: data[i].gender,
            dateOfBirth: data[i].dateOfBirth
              ? new Date(data[i].dateOfBirth)
              : undefined,
            address: data[i].address,
            nationalId: data[i].nationalId,
            insuranceProvider: data[i].insuranceProvider,
            insuranceId: data[i].insuranceId,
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
      `Imported ${results.created} customers, skipped ${results.skipped} for tenant ${tenantId}`,
    );
    return results;
  }

  async exportCustomers(tenantId: string): Promise<string> {
    const customers = await this.prisma.customer.findMany({
      where: { tenantId, isActive: true },
      orderBy: { firstName: 'asc' },
      include: {
        _count: { select: { sales: true } },
      },
    });

    const headers = [
      'First Name',
      'Last Name',
      'Email',
      'Phone',
      'Gender',
      'Date of Birth',
      'National ID',
      'Insurance Provider',
      'Insurance ID',
      'Total Purchases',
      'Notes',
    ];

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '';
      const str = String(val);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = customers.map((c) =>
      [
        escapeCsv(c.firstName),
        escapeCsv(c.lastName),
        escapeCsv(c.email),
        escapeCsv(c.phone),
        escapeCsv(c.gender),
        c.dateOfBirth ? c.dateOfBirth.toISOString().split('T')[0] : '',
        escapeCsv(c.nationalId),
        escapeCsv(c.insuranceProvider),
        escapeCsv(c.insuranceId),
        c._count?.sales ?? 0,
        escapeCsv(c.notes),
      ].join(','),
    );

    return [headers.join(','), ...rows].join('\n');
  }

  private serializeCustomer(customer: any): any {
    if (!customer) return customer;
    return {
      ...customer,
      dateOfBirth: customer.dateOfBirth
        ? customer.dateOfBirth.toISOString().split('T')[0]
        : null,
    };
  }
}
