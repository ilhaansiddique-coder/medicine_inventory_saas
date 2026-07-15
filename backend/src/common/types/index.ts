import { Request } from 'express';

export interface PaginationParams {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface TenantContext {
  tenantId: string;
  tenantSlug: string;
}

export interface JwtPayload {
  sub: string;
  email: string;
  tenantId: string;
  roles: string[];
  permissions: string[];
  isSuperAdmin: boolean;
  branchId?: string;
  firstName?: string;
  lastName?: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  tenantId: string;
  roles: string[];
  permissions: string[];
  isSuperAdmin: boolean;
  branchId?: string;
  firstName?: string;
  lastName?: string;
}

export interface RequestWithUser extends Request {
  user: AuthenticatedUser;
  tenant?: TenantContext;
  requestId?: string;
}

export interface RequestWithTenant extends Request {
  tenant: TenantContext;
  requestId?: string;
  user?: AuthenticatedUser;
}

export interface TranslationParams {
  [key: string]: string | number;
}

export interface WebhookPayload {
  event: string;
  tenantId: string;
  data: Record<string, unknown>;
  timestamp: string;
}

export interface AuditEvent {
  action: string;
  entity: string;
  entityId: string;
  oldValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  userId: string;
  tenantId: string;
  ip?: string;
  userAgent?: string;
}
