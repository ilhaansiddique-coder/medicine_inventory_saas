import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

@Injectable()
export class QueueService {
  private readonly logger = new Logger(QueueService.name);

  constructor(
    @InjectQueue('email') private emailQueue: Queue,
    @InjectQueue('notification') private notificationQueue: Queue,
    @InjectQueue('export') private exportQueue: Queue,
    @InjectQueue('backup') private backupQueue: Queue,
    @InjectQueue('webhook') private webhookQueue: Queue,
  ) {}

  async sendEmail(
    to: string,
    subject: string,
    template: string,
    data: Record<string, any>,
  ) {
    const job = await this.emailQueue.add('send-email', {
      to,
      subject,
      template,
      context: data,
    }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
    });
    this.logger.log(`Email job added: ${job.id}`);
    return job;
  }

  async sendPushNotification(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, any>,
  ) {
    const job = await this.notificationQueue.add('send-notification', {
      userId,
      title,
      body,
      type: data?.type || 'INFO',
      entity: data?.entity,
      entityId: data?.entityId,
      tenantId: data?.tenantId,
    }, {
      attempts: 2,
      backoff: { type: 'fixed', delay: 500 },
    });
    this.logger.log(`Notification job added: ${job.id}`);
    return job;
  }

  async generateExport(
    tenantId: string,
    type: string,
    filters: Record<string, any>,
    userId: string,
  ) {
    const job = await this.exportQueue.add('generate-export', {
      tenantId,
      type,
      filters,
      userId,
    }, {
      attempts: 2,
      backoff: { type: 'exponential', delay: 2000 },
    });
    this.logger.log(`Export job added: ${job.id} (type=${type}, tenant=${tenantId})`);
    return job;
  }

  async scheduleTask(
    taskName: string,
    data: Record<string, any>,
    delay?: number,
  ) {
    const job = await this.backupQueue.add(taskName, data, {
      delay: delay || 0,
      attempts: 1,
      removeOnComplete: 100,
      removeOnFail: 50,
    });
    this.logger.log(
      `Task scheduled: ${taskName} (job=${job.id}, delay=${delay || 0}ms)`,
    );
    return job;
  }

  async addEmailJob(data: {
    to: string;
    subject: string;
    template: string;
    context: Record<string, any>;
  }) {
    return this.sendEmail(data.to, data.subject, data.template, data.context);
  }

  async addNotificationJob(data: {
    userId: string;
    tenantId: string;
    title: string;
    body: string;
    type: string;
    entity?: string;
    entityId?: string;
  }) {
    return this.sendPushNotification(data.userId, data.title, data.body, {
      type: data.type,
      entity: data.entity,
      entityId: data.entityId,
      tenantId: data.tenantId,
    });
  }

  async getEmailQueueJobs(status?: string) {
    const states = status
      ? [status]
      : ['active', 'waiting', 'delayed', 'completed', 'failed'];
    const jobs: any[] = [];
    for (const state of states) {
      const stateJobs = await this.emailQueue.getJobs(state as any, 0, 20);
      jobs.push(
        ...stateJobs.map((j) => ({
          id: j.id,
          name: j.name,
          state,
          data: j.data,
          attempts: j.attemptsMade,
          timestamp: j.timestamp,
        })),
      );
    }
    return jobs;
  }

  async getNotificationQueueJobs(status?: string) {
    const states = status
      ? [status]
      : ['active', 'waiting', 'delayed', 'completed', 'failed'];
    const jobs: any[] = [];
    for (const state of states) {
      const stateJobs = await this.notificationQueue.getJobs(
        state as any,
        0,
        20,
      );
      jobs.push(
        ...stateJobs.map((j) => ({
          id: j.id,
          name: j.name,
          state,
          data: j.data,
          attempts: j.attemptsMade,
          timestamp: j.timestamp,
        })),
      );
    }
    return jobs;
  }

  async addWebhookJob(data: {
    webhookId: string;
    event: string;
    payload: any;
    tenantId: string;
    url: string;
    secret: string;
  }) {
    const job = await this.webhookQueue.add('deliver-webhook', data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 50,
      removeOnFail: 100,
    });
    this.logger.log(`Webhook job added: ${job.id} (webhook=${data.webhookId}, event=${data.event})`);
    return job;
  }

  async cleanQueues() {
    await this.emailQueue.clean(0, 100, 'completed');
    await this.emailQueue.clean(0, 100, 'failed');
    await this.notificationQueue.clean(0, 100, 'completed');
    await this.notificationQueue.clean(0, 100, 'failed');
    await this.exportQueue.clean(0, 100, 'completed');
    await this.exportQueue.clean(0, 100, 'failed');
    await this.backupQueue.clean(0, 100, 'completed');
    await this.backupQueue.clean(0, 100, 'failed');
    await this.webhookQueue.clean(0, 100, 'completed');
    await this.webhookQueue.clean(0, 100, 'failed');
    return { message: 'Queues cleaned' };
  }

  async pauseQueue(queueName: string) {
    const queue = this.resolveQueue(queueName);
    await queue.pause();
    return { message: `Queue '${queueName}' paused` };
  }

  async resumeQueue(queueName: string) {
    const queue = this.resolveQueue(queueName);
    await queue.resume();
    return { message: `Queue '${queueName}' resumed` };
  }

  private resolveQueue(queueName: string): Queue {
    switch (queueName) {
      case 'email':
        return this.emailQueue;
      case 'notification':
        return this.notificationQueue;
      case 'export':
        return this.exportQueue;
      case 'backup':
        return this.backupQueue;
      case 'webhook':
        return this.webhookQueue;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }
  }
}
