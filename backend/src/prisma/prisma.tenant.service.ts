import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaService } from './prisma.service';

const TENANT_SCOPED_MODELS = new Set<string>([
  'Branch',
  'Warehouse',
  'User',
  'Role',
  'Medicine',
  'Inventory',
  'StockTransfer',
  'Batch',
  'Purchase',
  'PurchaseItem',
  'Sale',
  'SaleItem',
  'Supplier',
  'Customer',
  'ApiKey',
  'Webhook',
  'WebhookDelivery',
  'AuditLog',
  'Notification',
  'Settings',
  'LandingPage',
  'Session',
  'Permission',
  'UserRole',
  'RolePermission',
]);

const SOFT_DELETE_MODELS = new Set<string>([
  'Medicine',
  'Supplier',
  'Customer',
  'User',
  'Role',
  'Permission',
  'Inventory',
  'Batch',
  'Purchase',
  'PurchaseItem',
  'Sale',
  'SaleItem',
  'Branch',
  'Warehouse',
  'StockTransfer',
  'Notification',
  'AuditLog',
  'Webhook',
  'WebhookDelivery',
  'ApiKey',
  'Settings',
  'LandingPage',
  'Session',
  'UserRole',
  'RolePermission',
]);

const ALLOWED_ACTIONS = new Set([
  'findUnique',
  'findMany',
  'findFirst',
  'create',
  'createMany',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'upsert',
  'count',
  'aggregate',
]);

@Injectable()
export class PrismaTenantService {
  private readonly logger = new Logger(PrismaTenantService.name);
  private clients = new Map<string, PrismaClient>();
  private readonly MAX_CLIENTS = 100;

  constructor(private prisma: PrismaService) {}

  getClient(tenantId: string): PrismaClient {
    let client = this.clients.get(tenantId);
    if (!client) {
      client = this.createTenantClient(tenantId);
      this.clients.set(tenantId, client);
      this.logger.log(`Created Prisma client for tenant: ${tenantId}`);
      this.cleanupClients();
    }
    return client;
  }

  private createTenantClient(tenantId: string): PrismaClient {
    const tenantPrisma = new PrismaClient({
      log:
        process.env.NODE_ENV === 'development'
          ? ['error', 'warn']
          : ['error'],
    });

    tenantPrisma.$use(async (params, next) => {
      if (params.action === 'delete' && params.model && SOFT_DELETE_MODELS.has(params.model)) {
        params.action = 'update';
        params.args.data = { deletedAt: new Date() };
      }
      if (params.action === 'deleteMany' && params.model && SOFT_DELETE_MODELS.has(params.model)) {
        params.action = 'updateMany';
        params.args.data = { deletedAt: new Date() };
      }
      return next(params);
    });

    tenantPrisma.$use(async (params, next) => {
      if (!ALLOWED_ACTIONS.has(params.action)) {
        return next(params);
      }

      const model = params.model;
      if (model && TENANT_SCOPED_MODELS.has(model)) {
        if (params.action === 'create' || params.action === 'createMany') {
          if (params.args?.data) {
            if (Array.isArray(params.args.data)) {
              params.args.data = params.args.data.map((d: any) => ({
                ...d,
                tenantId,
              }));
            } else {
              params.args.data = { ...params.args.data, tenantId };
            }
          }
        }

        if (
          params.action === 'findMany' ||
          params.action === 'findFirst' ||
          params.action === 'findUnique' ||
          params.action === 'update' ||
          params.action === 'updateMany' ||
          params.action === 'delete' ||
          params.action === 'deleteMany' ||
          params.action === 'count' ||
          params.action === 'aggregate' ||
          params.action === 'upsert'
        ) {
          params.args = params.args || {};
          params.args.where = params.args.where || {};
          params.args.where.tenantId = tenantId;
        }
      }

      return next(params);
    });

    return tenantPrisma;
  }

  private cleanupClients() {
    if (this.clients.size > this.MAX_CLIENTS) {
      const entries = Array.from(this.clients.entries());
      const toRemove = entries.slice(0, entries.length - 50);
      for (const [id] of toRemove) {
        this.clients.delete(id);
      }
      this.logger.log(`Cleaned up ${toRemove.length} stale Prisma clients`);
    }
  }

  async removeClient(tenantId: string) {
    const client = this.clients.get(tenantId);
    if (client) {
      await client.$disconnect();
      this.clients.delete(tenantId);
      this.logger.log(`Disconnected Prisma client for tenant: ${tenantId}`);
    }
  }

  async disconnectAll() {
    for (const [tenantId, client] of this.clients.entries()) {
      await client.$disconnect();
      this.logger.log(`Disconnected client: ${tenantId}`);
    }
    this.clients.clear();
  }
}
