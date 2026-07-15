import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class TenantInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TenantInterceptor.name);

  constructor(private readonly prisma: PrismaService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const tenantHeader = request.headers['x-tenant-id'] as string;

    if (!tenantHeader) {
      throw new BadRequestException(
        'X-Tenant-Id header is required',
      );
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantHeader },
      select: { id: true, slug: true, status: true },
    });

    if (!tenant) {
      throw new BadRequestException(`Tenant '${tenantHeader}' not found`);
    }

    if (
      tenant.status === 'INACTIVE' ||
      tenant.status === 'SUSPENDED' ||
      tenant.status === 'DELETED'
    ) {
      throw new BadRequestException(
        `Tenant is ${tenant.status.toLowerCase()}`,
      );
    }

    request.tenant = {
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
    };

    return next.handle();
  }
}
