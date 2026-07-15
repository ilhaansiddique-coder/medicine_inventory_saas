import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { QueueService } from './queue.service';
import { EmailProcessor } from './processors/email.processor';
import { NotificationProcessor } from './processors/notification.processor';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [
    BullModule.registerQueueAsync(
      {
        name: 'email',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          connection: {
            host: configService.get('bull.redis.host', 'localhost'),
            port: configService.get('bull.redis.port', 6379),
            password: configService.get('bull.redis.password'),
          },
        }),
      },
      {
        name: 'notification',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          connection: {
            host: configService.get('bull.redis.host', 'localhost'),
            port: configService.get('bull.redis.port', 6379),
            password: configService.get('bull.redis.password'),
          },
        }),
      },
      {
        name: 'export',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          connection: {
            host: configService.get('bull.redis.host', 'localhost'),
            port: configService.get('bull.redis.port', 6379),
            password: configService.get('bull.redis.password'),
          },
        }),
      },
      {
        name: 'backup',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          connection: {
            host: configService.get('bull.redis.host', 'localhost'),
            port: configService.get('bull.redis.port', 6379),
            password: configService.get('bull.redis.password'),
          },
        }),
      },
      {
        name: 'webhook',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          connection: {
            host: configService.get('bull.redis.host', 'localhost'),
            port: configService.get('bull.redis.port', 6379),
            password: configService.get('bull.redis.password'),
          },
        }),
      },
    ),
    NotificationModule,
  ],
  providers: [QueueService, EmailProcessor, NotificationProcessor],
  exports: [QueueService, BullModule],
})
export class QueueModule {}
