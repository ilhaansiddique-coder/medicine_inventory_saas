import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';
import { CreateWebhookDto, WebhookEvent } from './dto/create-webhook.dto';
import { UpdateWebhookDto } from './dto/update-webhook.dto';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private prisma: PrismaService,
    private queueService: QueueService,
  ) {}

  async findAll(tenantId: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const where: Prisma.WebhookWhereInput = { tenantId };

    const [data, total] = await Promise.all([
      this.prisma.webhook.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { deliveries: true } } },
      }),
      this.prisma.webhook.count({ where }),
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

  async findById(id: string, tenantId: string) {
    const webhook = await this.prisma.webhook.findFirst({
      where: { id, tenantId },
      include: {
        deliveries: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });

    if (!webhook) {
      throw new NotFoundException('Webhook not found');
    }

    return webhook;
  }

  async create(dto: CreateWebhookDto, tenantId: string) {
    const secret = dto.secret || this.generateSecret();

    const webhook = await this.prisma.webhook.create({
      data: {
        name: dto.name,
        url: dto.url,
        secret,
        events: dto.events as any[],
        isActive: dto.isActive ?? true,
        tenantId,
      },
    });

    return webhook;
  }

  async update(id: string, dto: UpdateWebhookDto, tenantId: string) {
    const webhook = await this.prisma.webhook.findFirst({
      where: { id, tenantId },
    });

    if (!webhook) {
      throw new NotFoundException('Webhook not found');
    }

    return this.prisma.webhook.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.url !== undefined && { url: dto.url }),
        ...(dto.secret !== undefined && { secret: dto.secret }),
        ...(dto.events !== undefined && { events: dto.events as any[] }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async delete(id: string, tenantId: string) {
    const webhook = await this.prisma.webhook.findFirst({
      where: { id, tenantId },
    });

    if (!webhook) {
      throw new NotFoundException('Webhook not found');
    }

    await this.prisma.webhookDelivery.deleteMany({ where: { webhookId: id } });
    return this.prisma.webhook.delete({ where: { id } });
  }

  async trigger(event: string, payload: any, tenantId: string) {
    const webhooks = await this.prisma.webhook.findMany({
      where: {
        tenantId,
        isActive: true,
        events: { array_contains: [event] as any },
      },
    });

    if (webhooks.length === 0) {
      return { triggered: 0, webhooks: [] };
    }

    const results = await Promise.all(
      webhooks.map((webhook) => this.deliverWebhook(webhook, event, payload)),
    );

    return { triggered: webhooks.length, results };
  }

  private async deliverWebhook(
    webhook: any,
    event: string,
    payload: any,
  ) {
    const timestamp = Date.now();
    const rawBody = JSON.stringify({ event, tenantId: webhook.tenantId, data: payload, timestamp: new Date().toISOString() });
    const signature = this.computeSignature(rawBody, webhook.secret || '');

    const delivery = await this.prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        event,
        requestBody: payload as any,
        status: 'PENDING',
        attempts: 0,
        maxAttempts: 3,
      },
    });

    try {
      const response = await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Event': event,
          'X-Webhook-Delivery-Id': delivery.id,
          'X-Webhook-Timestamp': String(timestamp),
        },
        body: rawBody,
      });

      const responseText = await response.text();
      let responseBody: any = responseText;
      try {
        responseBody = JSON.parse(responseText);
      } catch {}

      const isSuccess = response.ok;

      await this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: isSuccess ? 'SUCCESS' : 'FAILED',
          responseCode: response.status,
          responseBody: typeof responseBody === 'string' ? { body: responseBody } : responseBody,
          attempts: 1,
          completedAt: new Date(),
          ...(isSuccess ? {} : { errorMessage: `HTTP ${response.status}: ${response.statusText}` }),
        },
      });

      return {
        webhookId: webhook.id,
        deliveryId: delivery.id,
        status: isSuccess ? 'success' : 'failed',
        statusCode: response.status,
      };
    } catch (error: any) {
      await this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: 'FAILED',
          attempts: 1,
          errorMessage: error.message,
          completedAt: new Date(),
        },
      });

      return {
        webhookId: webhook.id,
        deliveryId: delivery.id,
        status: 'failed',
        error: error.message,
      };
    }
  }

  async getDeliveries(
    webhookId: string,
    tenantId: string,
    page: number = 1,
    limit: number = 20,
  ) {
    const webhook = await this.prisma.webhook.findFirst({
      where: { id: webhookId, tenantId },
    });

    if (!webhook) {
      throw new NotFoundException('Webhook not found');
    }

    const skip = (page - 1) * limit;
    const where: Prisma.WebhookDeliveryWhereInput = { webhookId };

    const [data, total] = await Promise.all([
      this.prisma.webhookDelivery.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.webhookDelivery.count({ where }),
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

  async retryDelivery(webhookId: string, deliveryId: string, tenantId: string) {
    const webhook = await this.prisma.webhook.findFirst({
      where: { id: webhookId, tenantId },
    });

    if (!webhook) {
      throw new NotFoundException('Webhook not found');
    }

    const delivery = await this.prisma.webhookDelivery.findFirst({
      where: { id: deliveryId, webhookId },
    });

    if (!delivery) {
      throw new NotFoundException('Delivery not found');
    }

    if (delivery.attempts >= delivery.maxAttempts) {
      throw new NotFoundException('Max retry attempts reached');
    }

    const timestamp = Date.now();
    const rawBody = JSON.stringify({
      event: delivery.event,
      tenantId,
      data: delivery.requestBody,
      timestamp: new Date().toISOString(),
    });
    const signature = this.computeSignature(rawBody, webhook.secret || '');

    try {
      const response = await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Event': delivery.event,
          'X-Webhook-Delivery-Id': delivery.id,
          'X-Webhook-Timestamp': String(timestamp),
          'X-Webhook-Retry': 'true',
        },
        body: rawBody,
      });

      const responseText = await response.text();
      let responseBody: any = responseText;
      try {
        responseBody = JSON.parse(responseText);
      } catch {}

      const isSuccess = response.ok;

      await this.prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: {
          status: isSuccess ? 'SUCCESS' : 'FAILED',
          responseCode: response.status,
          responseBody: typeof responseBody === 'string' ? { body: responseBody } : responseBody,
          attempts: delivery.attempts + 1,
          completedAt: isSuccess ? new Date() : undefined,
          errorMessage: isSuccess ? null : `HTTP ${response.status}: ${response.statusText}`,
          nextRetryAt: isSuccess ? null : new Date(Date.now() + 5 * 60 * 1000),
        },
      });

      return {
        deliveryId,
        status: isSuccess ? 'success' : 'failed',
        statusCode: response.status,
        attempt: delivery.attempts + 1,
      };
    } catch (error: any) {
      await this.prisma.webhookDelivery.update({
        where: { id: deliveryId },
        data: {
          status: 'FAILED',
          attempts: delivery.attempts + 1,
          errorMessage: error.message,
          nextRetryAt: new Date(Date.now() + 5 * 60 * 1000),
        },
      });

      return {
        deliveryId,
        status: 'failed',
        error: error.message,
        attempt: delivery.attempts + 1,
      };
    }
  }

  verifySignature(payload: string, signature: string, secret: string): boolean {
    const computed = this.computeSignature(payload, secret);
    return crypto.timingSafeEqual(
      Buffer.from(computed),
      Buffer.from(signature),
    );
  }

  private computeSignature(payload: string, secret: string): string {
    return crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');
  }

  generateSecret(): string {
    return `whsec_${uuidv4().replace(/-/g, '')}`;
  }
}
