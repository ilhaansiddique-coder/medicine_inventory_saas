import {
  Injectable,
  NestMiddleware,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { PrismaService } from '../../prisma/prisma.service';

interface CachedTenant {
  id: string;
  slug: string;
  status: string;
}

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  private readonly logger = new Logger(TenantMiddleware.name);
  private readonly cache = new Map<string, CachedTenant>();
  private cacheExpiryMs = 60_000;
  private lastFullRefresh = 0;
  private readonly maxCacheSize = 2000;

  constructor(private readonly prisma: PrismaService) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const headerTenant = (req.headers['x-tenant-id'] as string) || '';
      const subdomain = this.extractSubdomain(req);
      const identifier = subdomain || headerTenant;

      if (!identifier) {
        return this.sendError(
          res,
          req,
          400,
          'Tenant identifier is required (X-Tenant-Id header or subdomain)',
        );
      }

      let tenant = this.cache.get(identifier);
      const now = Date.now();

      if (!tenant || now - this.lastFullRefresh > this.cacheExpiryMs) {
        tenant = await this.prisma.tenant.findFirst({
          where: {
            OR: [
              { slug: identifier },
              ...(this.isUUID(identifier)
                ? [{ id: identifier }]
                : []),
            ],
          },
          select: { id: true, slug: true, status: true },
        });

        if (!tenant) {
          return this.sendError(
            res,
            req,
            400,
            `Tenant '${identifier}' not found`,
          );
        }

        if (
          tenant.status === 'INACTIVE' ||
          tenant.status === 'SUSPENDED' ||
          tenant.status === 'DELETED'
        ) {
          return this.sendError(
            res,
            req,
            400,
            `Tenant '${identifier}' is ${tenant.status.toLowerCase()}`,
          );
        }

        if (now - this.lastFullRefresh > this.cacheExpiryMs) {
          this.cache.clear();
          this.lastFullRefresh = now;
        }

        if (this.cache.size >= this.maxCacheSize) {
          this.cache.clear();
          this.lastFullRefresh = now;
        }

        this.cache.set(identifier, tenant);
      }

      (req as any).tenant = {
        tenantId: tenant.id,
        tenantSlug: tenant.slug,
      };

      next();
    } catch (error) {
      this.logger.error(
        `Tenant middleware error: ${(error as Error).message}`,
        (error as Error).stack,
      );
      next(error);
    }
  }

  private sendError(
    res: Response,
    req: Request,
    statusCode: number,
    message: string,
  ): void {
    res.status(statusCode).json({
      success: false,
      statusCode,
      error: {
        message,
        code: 'BAD_REQUEST',
      },
      timestamp: new Date().toISOString(),
      path: req.url,
    });
  }

  private extractSubdomain(req: Request): string | null {
    const host = req.headers.host || req.hostname || '';
    const parts = host.split('.');
    if (parts.length > 2 && parts[0] !== 'www' && parts[0] !== 'api') {
      return parts[0];
    }
    return null;
  }

  private isUUID(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    );
  }
}
