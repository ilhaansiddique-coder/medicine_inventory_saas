import { Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationGateway } from '../../notification/notification.gateway';

interface NotificationJobData {
  userId: string;
  tenantId: string;
  title: string;
  body: string;
  type?: string;
  entity?: string;
  entityId?: string;
  channels?: string[];
}

@Injectable()
@Processor('notification')
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    private prisma: PrismaService,
    private notificationGateway: NotificationGateway,
  ) {
    super();
  }

  async process(job: Job<NotificationJobData, any, string>): Promise<any> {
    const {
      userId,
      tenantId,
      title,
      body,
      type = 'INFO',
      entity,
      entityId,
      channels = ['in_app'],
    } = job.data;

    this.logger.log(
      `Processing notification job #${job.id} for user ${userId}`,
    );

    try {
      const notification = await this.prisma.notification.create({
        data: {
          userId,
          tenantId,
          title,
          body,
          type,
          entity,
          entityId,
        },
      });

      if (channels.includes('in_app')) {
        this.notificationGateway.sendToUser(userId, {
          id: notification.id,
          title,
          body,
          type,
          entity,
          entityId,
          isRead: false,
          createdAt: notification.createdAt,
        });
        this.logger.log(
          `In-app notification sent to user ${userId}`,
        );
      }

      if (channels.includes('push')) {
        await this.sendPushNotification(userId, title, body, {
          notificationId: notification.id,
          type,
          entity,
          entityId,
        });
      }

      this.logger.log(`Notification job #${job.id} completed`);
      return { sent: true, notificationId: notification.id, channels };
    } catch (error) {
      this.logger.error(
        `Notification job #${job.id} failed: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  private async sendPushNotification(
    userId: string,
    title: string,
    body: string,
    data: Record<string, any>,
  ): Promise<void> {
    this.logger.log(
      `Push notification to user ${userId}: ${title}`,
    );
    try {
      this.notificationGateway.sendToUser(userId, {
        type: 'push',
        title,
        body,
        data,
        isRead: false,
        createdAt: new Date(),
      });
    } catch (error) {
      this.logger.warn(`Push notification failed for user ${userId}: ${error.message}`);
    }
  }
}
