import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AuditService } from './audit.service';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(private auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const method = request.method;
    const url = request.url;
    const user = request.user;
    const tenant = request.tenant;

    if (!user || !tenant) {
      return next.handle();
    }

    const entity = this.extractEntity(url, method);
    const entityId = this.extractEntityId(url);
    const action = this.mapAction(method);
    const oldValues = method === 'PUT' || method === 'PATCH'
      ? request.body
      : undefined;

    const startTime = Date.now();

    return next.handle().pipe(
      tap({
        next: (response) => {
          try {
            const newValues = method === 'POST'
              ? response?.data || response
              : method === 'PUT' || method === 'PATCH'
                ? request.body
                : undefined;

            const extractedId = entityId || (response?.data?.id || response?.id);

            if (entity && action) {
              this.auditService.log({
                action,
                entity,
                entityId: String(extractedId || 'unknown'),
                oldValues,
                newValues,
                userId: user.id || user.sub,
                tenantId: tenant.tenantId,
                ipAddress: request.ip || request.socket?.remoteAddress,
                userAgent: request.headers?.['user-agent'],
                metadata: {
                  method,
                  url,
                  duration: Date.now() - startTime,
                  statusCode: context.switchToHttp().getResponse().statusCode,
                },
              });
            }
          } catch (error: any) {
            this.logger.error(`Audit interceptor error: ${error.message}`);
          }
        },
        error: (error: any) => {
          this.auditService.log({
            action: this.mapAction(method) || 'VIEW',
            entity: this.extractEntity(url, method) || 'Unknown',
            entityId: entityId || 'unknown',
            userId: user.id || user.sub,
            tenantId: tenant.tenantId,
            ipAddress: request.ip,
            userAgent: request.headers?.['user-agent'],
            metadata: {
              method,
              url,
              duration: Date.now() - startTime,
              error: error.message,
              statusCode: error.status || 500,
            },
          });
        },
      }),
    );
  }

  private extractEntity(url: string, method: string): string | undefined {
    const parts = url.split('?')[0].split('/').filter(Boolean);
    if (parts.length < 2) return undefined;

    const versionIndex = parts.findIndex((p) => p.startsWith('v'));
    const startIdx = versionIndex >= 0 ? versionIndex + 1 : 0;

    const entityMap: Record<string, string> = {
      medicines: 'MedicineCatalog',
      medicine: 'MedicineCatalog',
      purchases: 'Purchase',
      purchase: 'Purchase',
      sales: 'Sale',
      sale: 'Sale',
      suppliers: 'Supplier',
      supplier: 'Supplier',
      customers: 'Customer',
      customer: 'Customer',
      users: 'User',
      user: 'User',
      roles: 'Role',
      role: 'Role',
      inventory: 'Inventory',
      notifications: 'Notification',
      notification: 'Notification',
      webhooks: 'Webhook',
      webhook: 'Webhook',
      'api-keys': 'ApiKey',
      settings: 'Settings',
      reports: 'Report',
      report: 'Report',
      tenants: 'Tenant',
      tenant: 'Tenant',
      invoices: 'Invoice',
      invoice: 'Invoice',
      payments: 'Payment',
      payment: 'Payment',
      batches: 'Batch',
      batch: 'Batch',
    };

    const entitySegment = parts[startIdx];
    return entityMap[entitySegment] || entitySegment;
  }

  private extractEntityId(url: string): string | undefined {
    const parts = url.split('?')[0].split('/').filter(Boolean);
    for (const part of parts) {
      if (/^[a-zA-Z0-9_-]{20,}$/.test(part)) {
        return part;
      }
    }
    return undefined;
  }

  private mapAction(method: string): string | undefined {
    switch (method) {
      case 'POST':
        return 'CREATE';
      case 'PUT':
      case 'PATCH':
        return 'UPDATE';
      case 'DELETE':
        return 'DELETE';
      case 'GET':
        return 'VIEW';
      default:
        return undefined;
    }
  }
}
