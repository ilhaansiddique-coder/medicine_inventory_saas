import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { Reflector } from '@nestjs/core';
import { RequestWithTenant } from '../types';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithTenant>();
    const { tenant, user } = request;

    if (!tenant) {
      throw new ForbiddenException('Tenant context is required');
    }

    if (user?.isSuperAdmin) {
      return true;
    }

    if (user && user.tenantId !== tenant.tenantId) {
      throw new ForbiddenException('You do not belong to this tenant');
    }

    return true;
  }
}
