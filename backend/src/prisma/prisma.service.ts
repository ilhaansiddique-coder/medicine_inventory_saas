import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AsyncLocalStorage } from 'node:async_hooks';

export const tenantStorage = new AsyncLocalStorage<{ tenantId: string }>();

const TENANT_EXCLUDED_MODELS = new Set<string>([
  'Tenant',
  'Language',
  'SubscriptionPlan',
  'TranslationKey',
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

const WRITE_ACTIONS = new Set([
  'create',
  'createMany',
  'upsert',
]);

const FILTER_ACTIONS = new Set([
  'findUnique',
  'findFirst',
  'findMany',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'count',
  'aggregate',
]);

const SOFT_DELETE_READ_ACTIONS = new Set([
  'findUnique',
  'findFirst',
  'findMany',
  'count',
  'aggregate',
]);

const SOFT_DELETE_ACTIONS = new Set([
  'delete',
  'deleteMany',
]);

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'info' },
      ],
    });
  }

  async onModuleInit() {
    this.$use(async (params, next) => {
      const start = Date.now();
      const result = await next(params);
      const duration = Date.now() - start;
      if (duration > 500) {
        this.logger.warn(
          `Slow query (${duration}ms): ${params.model}.${params.action}`,
        );
      }
      if (process.env.NODE_ENV === 'development') {
        this.logger.debug(
          `Query: ${params.model}.${params.action} | Duration: ${duration}ms`,
        );
      }
      return result;
    });

    this.$use(async (params, next) => {
      const model = params.model;
      if (model && SOFT_DELETE_MODELS.has(model)) {
        if (SOFT_DELETE_ACTIONS.has(params.action)) {
          if (params.action === 'delete') {
            params.action = 'update';
          } else if (params.action === 'deleteMany') {
            params.action = 'updateMany';
          }
          params.args.data = { deletedAt: new Date() };
        }

        if (SOFT_DELETE_READ_ACTIONS.has(params.action)) {
          params.args = params.args || {};
          params.args.where = params.args.where || {};
          if (!('deletedAt' in params.args.where)) {
            params.args.where.deletedAt = null;
          }
        }
      }
      return next(params);
    });

    this.$use(async (params, next) => {
      const model = params.model;
      if (model && !TENANT_EXCLUDED_MODELS.has(model)) {
        const ctx = tenantStorage.getStore();
        const tenantId = ctx?.tenantId;

        if (tenantId) {
          if (WRITE_ACTIONS.has(params.action)) {
            if (params.args?.data) {
              if (Array.isArray(params.args.data)) {
                params.args.data = params.args.data.map((d: any) => ({
                  ...d,
                  tenantId,
                }));
              } else {
                params.args.data = {
                  ...params.args.data,
                  tenantId,
                };
              }
            }
          }

          if (FILTER_ACTIONS.has(params.action)) {
            params.args = params.args || {};
            params.args.where = params.args.where || {};
            params.args.where.tenantId = tenantId;
          }
        }
      }
      return next(params);
    });

    if (process.env.NODE_ENV !== 'production') {
      (this as any).$on('query', (e: any) => {
        this.logger.debug(
          `Query: ${e.query} | Params: ${e.params} | Duration: ${e.duration}ms`,
        );
      });
    }

    (this as any).$on('error', (e: any) => {
      this.logger.error(`Database error: ${e.message}`);
    });

    await this.$connect();
    this.logger.log('Database connection established');
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }

  async cleanDatabase(tenantId?: string) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Database cleaning is not allowed in production');
    }
    if (tenantId) {
      const models = [
        'Notification',
        'AuditLog',
        'WebhookDelivery',
        'Webhook',
        'ApiKey',
        'Session',
        'UserRole',
        'RolePermission',
        'Role',
        'Permission',
      ];
      for (const model of models) {
        await (this as any)[model].deleteMany({ where: { tenantId } });
      }
    }
    this.logger.warn(`Database cleaned for tenant: ${tenantId || 'all'}`);
  }

  static runWithTenant<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
    return tenantStorage.run({ tenantId }, fn);
  }
}
