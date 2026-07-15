import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { TenantQueryDto } from './dto/tenant-query.dto';
import { PaginatedResult } from '../common/types';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class TenantService {
  private readonly logger = new Logger(TenantService.name);

  constructor(private prisma: PrismaService) {}

  async findById(id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            users: true,
            organizations: true,
            inventories: true,
            sales: true,
          },
        },
        subscriptions: {
          include: { plan: true },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    return tenant;
  }

  async findBySlug(slug: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug },
      include: {
        subscriptions: {
          include: { plan: true },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant with slug '${slug}' not found`);
    }

    return tenant;
  }

  async findAll(query: TenantQueryDto): Promise<PaginatedResult<any>> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const skip = (page - 1) * limit;
    const sortBy = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder || 'desc';

    const where: any = {};

    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }

    if (query.planId) {
      where.subscriptions = {
        some: { planId: query.planId },
      };
    }

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { slug: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.tenant.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          _count: {
            select: {
              users: true,
              organizations: true,
              sales: true,
            },
          },
          subscriptions: {
            include: { plan: { select: { id: true, name: true } } },
          },
        },
      }),
      this.prisma.tenant.count({ where }),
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

  async create(dto: CreateTenantDto) {
    const existing = await this.prisma.tenant.findFirst({
      where: {
        OR: [{ slug: dto.slug }, { email: dto.adminEmail }],
      },
    });

    if (existing) {
      if (existing.slug === dto.slug) {
        throw new ConflictException(
          `Tenant with slug '${dto.slug}' already exists`,
        );
      }
      throw new ConflictException(
        'A tenant with this admin email already exists',
      );
    }

    if (dto.subdomain) {
      const existingSub = await this.prisma.tenant.findUnique({
        where: { subdomain: dto.subdomain },
      });
      if (existingSub) {
        throw new ConflictException(
          `Subdomain '${dto.subdomain}' is already taken`,
        );
      }
    }

    const schemaName = `tenant_${dto.slug.replace(/-/g, '_')}`;

    const tenant = await this.prisma.tenant.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        domain: dto.domain,
        subdomain: dto.subdomain,
        email: dto.adminEmail,
        settings: {
          schemaName,
          timezone: 'UTC',
          currency: 'USD',
          dateFormat: 'MM/DD/YYYY',
          ...(dto.settings || {}),
        },
        isActive: true,
      },
    });

    let planId = dto.planId;
    let plan = null;
    if (!planId) {
      const freePlan = await this.prisma.subscriptionPlan.findFirst({
        where: {
          name: { contains: 'Free', mode: 'insensitive' },
          isActive: true,
        },
        orderBy: { sortOrder: 'asc' },
      });
      planId = freePlan?.id;
      plan = freePlan;
    } else {
      plan = await this.prisma.subscriptionPlan.findUnique({
        where: { id: planId },
      });
    }

    if (planId && plan) {
      const trialDays = dto.trialDays ?? plan.trialDays;
      const now = new Date();

      await this.prisma.subscription.create({
        data: {
          tenantId: tenant.id,
          planId: plan.id,
          status: trialDays > 0 ? 'TRIAL' : 'ACTIVE',
          startDate: trialDays > 0 ? null : now,
          endDate: null,
          trialStartDate: trialDays > 0 ? now : null,
          trialEndDate:
            trialDays > 0
              ? new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000)
              : null,
          trialStatus: trialDays > 0 ? 'ACTIVE' : 'NOT_TRIALED',
          autoRenew: true,
        },
      });
    }

    const organization = await this.prisma.organization.create({
      data: {
        tenantId: tenant.id,
        name: dto.name,
        legalName: dto.name,
        email: dto.adminEmail,
        isDefault: true,
        isActive: true,
      },
    });

    const branch = await this.prisma.branch.create({
      data: {
        organizationId: organization.id,
        tenantId: tenant.id,
        name: 'Headquarters',
        code: `HQ-${dto.slug.toUpperCase().replace(/-/g, '')}`,
        email: dto.adminEmail,
        isActive: true,
      },
    });

    const warehouse = await this.prisma.warehouse.create({
      data: {
        organizationId: organization.id,
        tenantId: tenant.id,
        branchId: branch.id,
        name: 'Main Warehouse',
        code: `WH-MAIN-${dto.slug.toUpperCase().replace(/-/g, '')}`,
        type: 'MAIN',
        isActive: true,
      },
    });

    const defaultRoles = [
      {
        name: 'SuperAdmin',
        description: 'Super administrator with all permissions',
        isSystem: true,
        isDefault: false,
      },
      {
        name: 'Admin',
        description: 'Administrator',
        isSystem: true,
        isDefault: false,
      },
      {
        name: 'Pharmacist',
        description: 'Pharmacist',
        isSystem: true,
        isDefault: true,
      },
      {
        name: 'Cashier',
        description: 'Cashier / Sales staff',
        isSystem: true,
        isDefault: false,
      },
      {
        name: 'Viewer',
        description: 'Read-only viewer',
        isSystem: true,
        isDefault: false,
      },
    ];

    const createdRoles: Record<string, string> = {};
    for (const roleDef of defaultRoles) {
      const role = await this.prisma.role.create({
        data: {
          tenantId: tenant.id,
          name: roleDef.name,
          description: roleDef.description,
          isSystem: roleDef.isSystem,
          isDefault: roleDef.isDefault,
        },
      });
      createdRoles[roleDef.name] = role.id;
    }

    const allPermissions = await this.prisma.permission.findMany();
    if (allPermissions.length > 0) {
      const superAdminRoleId = createdRoles['SuperAdmin'];
      await this.prisma.rolePermission.createMany({
        data: allPermissions.map((perm) => ({
          roleId: superAdminRoleId,
          permissionId: perm.id,
        })),
        skipDuplicates: true,
      });

      const adminPerms = allPermissions.filter(
        (p) =>
          !p.name.includes('tenant.delete') &&
          !p.name.includes('subscription'),
      );
      const adminRoleId = createdRoles['Admin'];
      await this.prisma.rolePermission.createMany({
        data: adminPerms.map((perm) => ({
          roleId: adminRoleId,
          permissionId: perm.id,
        })),
        skipDuplicates: true,
      });

      const coreResources = [
        'medicine',
        'inventory',
        'batch',
        'sale',
        'customer',
        'purchase',
      ];
      const pharmacistPerms = allPermissions.filter((p) =>
        coreResources.some(
          (r) => p.resource === r || p.name.startsWith(`${r}:`),
        ),
      );
      const pharmacistRoleId = createdRoles['Pharmacist'];
      await this.prisma.rolePermission.createMany({
        data: pharmacistPerms.map((perm) => ({
          roleId: pharmacistRoleId,
          permissionId: perm.id,
        })),
        skipDuplicates: true,
      });

      const cashierResources = ['sale', 'customer', 'medicine'];
      const cashierPerms = allPermissions.filter(
        (p) =>
          cashierResources.some(
            (r) => p.resource === r || p.name.startsWith(`${r}:`),
          ) &&
          !p.name.endsWith(':delete'),
      );
      const cashierRoleId = createdRoles['Cashier'];
      await this.prisma.rolePermission.createMany({
        data: cashierPerms.map((perm) => ({
          roleId: cashierRoleId,
          permissionId: perm.id,
        })),
        skipDuplicates: true,
      });

      const viewerPerms = allPermissions.filter((p) =>
        p.name.endsWith(':read'),
      );
      const viewerRoleId = createdRoles['Viewer'];
      await this.prisma.rolePermission.createMany({
        data: viewerPerms.map((perm) => ({
          roleId: viewerRoleId,
          permissionId: perm.id,
        })),
        skipDuplicates: true,
      });
    }

    const passwordHash = await bcrypt.hash(dto.adminPassword, 12);
    const user = await this.prisma.user.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        email: dto.adminEmail,
        passwordHash,
        firstName: dto.adminFirstName,
        lastName: dto.adminLastName,
        status: 'ACTIVE',
      },
    });

    await this.prisma.userRole.create({
      data: {
        userId: user.id,
        roleId: createdRoles['SuperAdmin'],
      },
    });

    this.logger.log(
      `Tenant '${dto.slug}' created with admin '${dto.adminEmail}' (schema: ${schemaName})`,
    );

    return {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        schemaName,
        createdAt: tenant.createdAt,
      },
      adminUser: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      organization: {
        id: organization.id,
        name: organization.name,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
      },
      warehouse: {
        id: warehouse.id,
        name: warehouse.name,
        code: warehouse.code,
      },
      roles: Object.keys(createdRoles).map((name) => ({
        name,
        id: createdRoles[name],
      })),
    };
  }

  async update(id: string, dto: UpdateTenantDto) {
    await this.findById(id);

    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.domain !== undefined) data.domain = dto.domain;
    if (dto.subdomain !== undefined) data.subdomain = dto.subdomain;
    if (dto.logo !== undefined) data.logo = dto.logo;
    if (dto.favicon !== undefined) data.favicon = dto.favicon;
    if (dto.email !== undefined) data.email = dto.email;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.settings !== undefined) data.settings = dto.settings;
    if (dto.metadata !== undefined) data.metadata = dto.metadata;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    if (dto.subdomain) {
      const existing = await this.prisma.tenant.findFirst({
        where: { subdomain: dto.subdomain, id: { not: id } },
      });
      if (existing) {
        throw new ConflictException(
          `Subdomain '${dto.subdomain}' is already taken`,
        );
      }
    }

    return this.prisma.tenant.update({ where: { id }, data });
  }

  async deactivate(id: string) {
    await this.findById(id);

    await this.prisma.tenant.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });

    this.logger.log(`Tenant '${id}' deactivated`);

    return { id, isActive: false, deactivatedAt: new Date().toISOString() };
  }

  async reactivate(id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    await this.prisma.tenant.update({
      where: { id },
      data: { isActive: true, deletedAt: null },
    });

    this.logger.log(`Tenant '${id}' reactivated`);

    return { id, isActive: true };
  }

  async getTenantStats(id: string) {
    await this.findById(id);

    const [
      userCount,
      medicineCount,
      supplierCount,
      customerCount,
      purchaseCount,
      saleCount,
      warehouseCount,
      branchCount,
    ] = await Promise.all([
      this.prisma.user.count({ where: { tenantId: id } }),
      this.prisma.medicineCatalog.count({
        where: { tenantId: id, isActive: true },
      }),
      this.prisma.supplier.count({
        where: { tenantId: id, isActive: true },
      }),
      this.prisma.customer.count({
        where: { tenantId: id, isActive: true },
      }),
      this.prisma.purchase.count({ where: { tenantId: id } }),
      this.prisma.sale.count({ where: { tenantId: id } }),
      this.prisma.warehouse.count({
        where: { tenantId: id, isActive: true },
      }),
      this.prisma.branch.count({
        where: { tenantId: id, isActive: true },
      }),
    ]);

    const lowStockCount = await this.prisma.inventory.count({
      where: {
        tenantId: id,
        quantity: { gt: 0 },
      },
    });

    const subscription = await this.prisma.subscription.findUnique({
      where: { tenantId: id },
      include: { plan: true },
    });

    return {
      users: userCount,
      medicines: medicineCount,
      suppliers: supplierCount,
      customers: customerCount,
      purchases: purchaseCount,
      sales: saleCount,
      warehouses: warehouseCount,
      branches: branchCount,
      totalInventoryEntries: lowStockCount,
      plan: subscription
        ? {
            id: subscription.plan.id,
            name: subscription.plan.name,
            maxUsers: subscription.plan.maxUsers,
            maxBranches: subscription.plan.maxBranches,
            maxWarehouses: subscription.plan.maxWarehouses,
            maxMedicines: subscription.plan.maxMedicines,
            maxStorageMb: subscription.plan.maxStorageMb,
          }
        : null,
      subscriptionStatus: subscription?.status ?? null,
    };
  }

  async checkSubscriptionLimits(tenantId: string) {
    const subscription = await this.prisma.subscription.findUnique({
      where: { tenantId },
      include: { plan: true },
    });

    if (!subscription || !subscription.plan) {
      return {
        hasLimits: false,
        message: 'No active subscription plan found',
        limits: null,
        usage: null,
      };
    }

    const plan = subscription.plan;

    const [userCount, medicineCount, branchCount, warehouseCount] =
      await Promise.all([
        this.prisma.user.count({ where: { tenantId } }),
        this.prisma.medicineCatalog.count({
          where: { tenantId, isActive: true },
        }),
        this.prisma.branch.count({
          where: { tenantId, isActive: true },
        }),
        this.prisma.warehouse.count({
          where: { tenantId, isActive: true },
        }),
      ]);

    const limits = {
      users: { used: userCount, max: plan.maxUsers, exceeded: userCount >= plan.maxUsers },
      medicines: { used: medicineCount, max: plan.maxMedicines, exceeded: medicineCount >= plan.maxMedicines },
      branches: { used: branchCount, max: plan.maxBranches, exceeded: branchCount >= plan.maxBranches },
      warehouses: { used: warehouseCount, max: plan.maxWarehouses, exceeded: warehouseCount >= plan.maxWarehouses },
    };

    return {
      hasLimits: true,
      plan: plan.name,
      limits,
      exceeded: Object.values(limits).some((l) => l.exceeded),
    };
  }

  async getCurrentPlan(tenantId: string) {
    const subscription = await this.prisma.subscription.findUnique({
      where: { tenantId },
      include: {
        plan: {
          include: {
            planFeatures: {
              include: { feature: true },
            },
          },
        },
      },
    });

    if (!subscription) {
      throw new NotFoundException('No subscription found for this tenant');
    }

    return {
      subscription: {
        id: subscription.id,
        status: subscription.status,
        startDate: subscription.startDate,
        endDate: subscription.endDate,
        trialStartDate: subscription.trialStartDate,
        trialEndDate: subscription.trialEndDate,
        trialStatus: subscription.trialStatus,
        autoRenew: subscription.autoRenew,
        cancelledAt: subscription.cancelledAt,
      },
      plan: {
        id: subscription.plan.id,
        name: subscription.plan.name,
        description: subscription.plan.description,
        price: subscription.plan.price,
        currency: subscription.plan.currency,
        billingCycle: subscription.plan.billingCycle,
        maxUsers: subscription.plan.maxUsers,
        maxBranches: subscription.plan.maxBranches,
        maxWarehouses: subscription.plan.maxWarehouses,
        maxMedicines: subscription.plan.maxMedicines,
        maxStorageMb: subscription.plan.maxStorageMb,
        trialDays: subscription.plan.trialDays,
        features: subscription.plan.planFeatures.map((pf) => ({
          key: pf.feature.key,
          name: pf.feature.name,
          description: pf.feature.description,
          isEnabled: pf.isEnabled,
          limitValue: pf.limitValue,
        })),
      },
    };
  }

  async updatePlan(tenantId: string, planId: string) {
    const tenant = await this.findById(tenantId);

    const plan = await this.prisma.subscriptionPlan.findUnique({
      where: { id: planId },
    });

    if (!plan) {
      throw new NotFoundException(`Subscription plan '${planId}' not found`);
    }

    if (!plan.isActive) {
      throw new BadRequestException(
        `Plan '${plan.name}' is no longer available`,
      );
    }

    const existingSubscription = await this.prisma.subscription.findUnique({
      where: { tenantId },
    });

    const now = new Date();

    if (existingSubscription) {
      await this.prisma.subscription.update({
        where: { tenantId },
        data: {
          planId: plan.id,
          status: 'ACTIVE',
          startDate: now,
          endDate: null,
          cancelledAt: null,
          cancellationReason: null,
        },
      });
    } else {
      await this.prisma.subscription.create({
        data: {
          tenantId,
          planId: plan.id,
          status: 'ACTIVE',
          startDate: now,
          autoRenew: true,
        },
      });
    }

    this.logger.log(
      `Tenant '${tenant.slug}' updated to plan '${plan.name}'`,
    );

    return {
      tenantId,
      plan: {
        id: plan.id,
        name: plan.name,
      },
      changedAt: now.toISOString(),
    };
  }

  async getLanguages(tenantId: string) {
    await this.findById(tenantId);

    const languages = await this.prisma.language.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    return languages.map((lang) => ({
      id: lang.id,
      code: lang.code,
      name: lang.name,
      nativeName: lang.nativeName,
      isDefault: lang.isDefault,
      direction: lang.code === 'ar' || lang.code === 'he' ? 'rtl' : 'ltr',
    }));
  }
}
