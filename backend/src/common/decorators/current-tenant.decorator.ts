import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { TenantContext } from '../types';

export const CurrentTenant = createParamDecorator(
  (data: keyof TenantContext | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return data ? request.tenant?.[data] : request.tenant;
  },
);
