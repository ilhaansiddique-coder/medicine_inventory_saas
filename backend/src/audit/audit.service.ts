import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditAction, Prisma } from '@prisma/client';

export interface AuditEvent {
  action: string | AuditAction;
  entity: string;
  entityId: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  userId?: string;
  tenantId: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, any>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private prisma: PrismaService) {}

  async log(event: AuditEvent) {
    try {
      return await this.prisma.auditLog.create({
        data: {
          action: event.action as AuditAction,
          entity: event.entity,
          entityId: event.entityId,
          oldValues: event.oldValues || undefined,
          newValues: event.newValues || undefined,
          userId: event.userId || undefined,
          tenantId: event.tenantId,
          ipAddress: event.ipAddress,
          userAgent: event.userAgent,
          metadata: event.metadata || undefined,
        },
      });
    } catch (error: any) {
      this.logger.error(`Failed to create audit log: ${error.message}`);
      return null;
    }
  }

  async findAll(
    tenantId: string,
    page: number = 1,
    limit: number = 50,
    action?: AuditAction,
    entity?: string,
    userId?: string,
    startDate?: string,
    endDate?: string,
    search?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.AuditLogWhereInput = { tenantId };

    if (action) where.action = action;
    if (entity) where.entity = entity;
    if (userId) where.userId = userId;

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    if (search) {
      where.OR = [
        { entity: { contains: search, mode: 'insensitive' } },
        { entityId: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, email: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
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

  async findByEntity(entity: string, entityId: string, tenantId: string) {
    return this.prisma.auditLog.findMany({
      where: { entity, entityId, tenantId },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
  }

  async findByUser(userId: string, tenantId: string) {
    return this.prisma.auditLog.findMany({
      where: { userId, tenantId },
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
  }

  async getActivitySummary(tenantId: string, startDate?: string, endDate?: string) {
    const dateFilter: any = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) dateFilter.lte = new Date(endDate);

    const where: Prisma.AuditLogWhereInput = { tenantId };

    if (Object.keys(dateFilter).length > 0) {
      where.createdAt = dateFilter;
    }

    const [byAction, byEntity, byUser, total] = await Promise.all([
      this.prisma.auditLog.groupBy({
        by: ['action'],
        where,
        _count: { action: true },
        orderBy: { _count: { action: 'desc' } },
      }),
      this.prisma.auditLog.groupBy({
        by: ['entity'],
        where,
        _count: { entity: true },
        orderBy: { _count: { entity: 'desc' } },
      }),
      this.prisma.auditLog.groupBy({
        by: ['userId'],
        where,
        _count: { userId: true },
        orderBy: { _count: { userId: 'desc' } },
        take: 20,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const userDetails = byUser.length > 0
      ? await this.prisma.user.findMany({
          where: { id: { in: byUser.map((u) => u.userId).filter(Boolean) as string[] } },
          select: { id: true, email: true, firstName: true, lastName: true },
        })
      : [];

    const userMap = new Map(userDetails.map((u) => [u.id, u]));

    return {
      total,
      byAction: byAction.map((a) => ({ action: a.action, count: a._count.action })),
      byEntity: byEntity.map((e) => ({ entity: e.entity, count: e._count.entity })),
      byUser: byUser.map((u) => ({
        userId: u.userId,
        count: u._count.userId,
        user: userMap.get(u.userId || '') || null,
      })),
    };
  }

  async exportLogs(
    tenantId: string,
    format: string = 'csv',
    actions?: AuditAction[],
    entities?: string[],
    startDate?: string,
    endDate?: string,
  ) {
    const where: Prisma.AuditLogWhereInput = { tenantId };

    if (actions && actions.length > 0) {
      where.action = { in: actions };
    }
    if (entities && entities.length > 0) {
      where.entity = { in: entities };
    }
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const logs = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
      take: 10000,
    });

    if (format === 'csv') {
      const headers = [
        'ID',
        'Action',
        'Entity',
        'Entity ID',
        'User Email',
        'IP Address',
        'User Agent',
        'Created At',
      ];
      const rows = logs.map((l) =>
        [
          l.id,
          l.action,
          l.entity,
          l.entityId,
          l.user?.email || '',
          l.ipAddress || '',
          l.userAgent || '',
          l.createdAt.toISOString(),
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','),
      );
      const csv = [headers.join(','), ...rows].join('\n');
      return { format: 'csv', data: csv, count: logs.length };
    }

    if (format === 'json') {
      return { format: 'json', data: logs, count: logs.length };
    }

    return { format, data: logs, count: logs.length };
  }

  async cleanup(olderThanDays: number) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);

    const result = await this.prisma.auditLog.deleteMany({
      where: { createdAt: { lt: cutoffDate } },
    });

    this.logger.log(`Cleaned up ${result.count} audit logs older than ${olderThanDays} days`);
    return { deletedCount: result.count, olderThan: cutoffDate };
  }

  async getRecentActivity(tenantId: string, limit: number = 10) {
    return this.prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
  }
}
