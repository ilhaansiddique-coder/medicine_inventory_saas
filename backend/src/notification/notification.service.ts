import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationGateway } from './notification.gateway';
import { NotificationType, Prisma } from '@prisma/client';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { UpdateNotificationPreferenceDto } from './dto/notification-preference.dto';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private prisma: PrismaService,
    private notificationGateway: NotificationGateway,
  ) {}

  async create(dto: CreateNotificationDto, userId: string, tenantId: string) {
    const notification = await this.prisma.notification.create({
      data: {
        userId,
        tenantId,
        type: dto.type,
        title: dto.title,
        message: dto.message,
        data: dto.data || undefined,
        actionUrl: dto.actionUrl,
      },
    });

    if (userId) {
      this.notificationGateway.sendToUser(userId, tenantId, notification);
    }

    return notification;
  }

  async createBulk(
    notifications: Array<{ userId: string } & CreateNotificationDto>,
    tenantId: string,
  ) {
    const created = await Promise.all(
      notifications.map((n) =>
        this.prisma.notification.create({
          data: {
            userId: n.userId,
            tenantId,
            type: n.type,
            title: n.title,
            message: n.message,
            data: n.data || undefined,
            actionUrl: n.actionUrl,
          },
        }),
      ),
    );

    for (const notification of created) {
      if (notification.userId) {
        this.notificationGateway.sendToUser(
          notification.userId,
          tenantId,
          notification,
        );
      }
    }

    return created;
  }

  async sendToRole(
    role: string,
    notification: CreateNotificationDto,
    tenantId: string,
  ) {
    const users = await this.prisma.user.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        userRoles: {
          some: {
            role: { name: role },
          },
        },
      },
      select: { id: true },
    });

    if (users.length === 0) {
      return { sent: 0, users: [] };
    }

    const bulkData = users.map((u) => ({
      userId: u.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      data: notification.data,
      actionUrl: notification.actionUrl,
    }));

    const created = await this.createBulk(bulkData, tenantId);

    this.notificationGateway.sendToRole(role, {
      id: created[0]?.id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      data: notification.data,
      actionUrl: notification.actionUrl,
      createdAt: new Date().toISOString(),
    });

    return { sent: created.length, users: users.map((u) => u.id) };
  }

  async sendToAll(notification: CreateNotificationDto, tenantId: string) {
    const users = await this.prisma.user.findMany({
      where: { tenantId, status: 'ACTIVE' },
      select: { id: true },
    });

    if (users.length === 0) {
      return { sent: 0, users: [] };
    }

    const bulkData = users.map((u) => ({
      userId: u.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      data: notification.data,
      actionUrl: notification.actionUrl,
    }));

    const created = await this.createBulk(bulkData, tenantId);

    this.notificationGateway.sendToTenant(tenantId, {
      title: notification.title,
      message: notification.message,
      type: notification.type,
      data: notification.data,
      actionUrl: notification.actionUrl,
      createdAt: new Date().toISOString(),
    });

    return { sent: created.length, users: users.map((u) => u.id) };
  }

  async findAll(
    userId: string,
    tenantId: string,
    page: number = 1,
    limit: number = 20,
    type?: NotificationType,
    isRead?: boolean,
  ) {
    const skip = (page - 1) * limit;
    const where: Prisma.NotificationWhereInput = { tenantId, userId };

    if (type) where.type = type;
    if (isRead !== undefined) where.isRead = isRead;

    const [data, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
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

  async findUnread(userId: string, tenantId: string) {
    const where: Prisma.NotificationWhereInput = {
      userId,
      tenantId,
      isRead: false,
    };

    const [data, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return { data, unreadCount: total };
  }

  async markAsRead(id: string, userId: string, tenantId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId, tenantId },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string, tenantId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, tenantId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return { updatedCount: result.count };
  }

  async delete(id: string, userId: string, tenantId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId, tenantId },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.delete({ where: { id } });
  }

  async deleteAll(userId: string, tenantId: string) {
    const result = await this.prisma.notification.deleteMany({
      where: { userId, tenantId },
    });

    return { deletedCount: result.count };
  }

  async getUnreadCount(userId: string, tenantId: string) {
    return this.prisma.notification.count({
      where: { userId, tenantId, isRead: false },
    });
  }

  async getNotificationPreferences(userId: string, tenantId: string) {
    return this.prisma.notificationPreference.findMany({
      where: { userId },
      orderBy: { notificationType: 'asc' },
    });
  }

  async updateNotificationPreferences(
    userId: string,
    preferences: UpdateNotificationPreferenceDto[],
    tenantId: string,
  ) {
    const results = await Promise.all(
      preferences.map((pref) =>
        this.prisma.notificationPreference.upsert({
          where: {
            userId_notificationType: {
              userId,
              notificationType: pref.notificationType,
            },
          },
          create: {
            userId,
            notificationType: pref.notificationType,
            emailEnabled: pref.emailEnabled ?? true,
            pushEnabled: pref.pushEnabled ?? true,
            smsEnabled: pref.smsEnabled ?? false,
            inAppEnabled: pref.inAppEnabled ?? true,
          },
          update: {
            emailEnabled: pref.emailEnabled,
            pushEnabled: pref.pushEnabled,
            smsEnabled: pref.smsEnabled,
            inAppEnabled: pref.inAppEnabled,
          },
        }),
      ),
    );

    return results;
  }
}
