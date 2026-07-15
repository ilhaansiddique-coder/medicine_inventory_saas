import { NestFactory } from '@nestjs/core';
import {
  Logger,
  VersioningType,
  VERSION_NEUTRAL,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { IoAdapter } from '@nestjs/platform-socket.io';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';

import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['log', 'error', 'warn', 'debug', 'verbose'],
    abortOnError: false,
    forceCloseConnections: true,
  });

  const configService = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  app.setGlobalPrefix(
    configService.get<string>('app.apiPrefix', 'api/v1'),
    {
      exclude: ['health', 'health/ready', 'health/live'],
    },
  );

  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
    prefix: 'v',
  });

  app.use(helmet());
  app.use(compression());
  app.use(cookieParser(configService.get<string>('app.secret')));

  app.enableCors({
    origin: configService.get<string[]>('app.corsOrigins', [
      'http://localhost:3000',
    ]),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Tenant-Id',
      'X-Request-Id',
      'Accept-Language',
      'X-Forwarded-For',
    ],
    exposedHeaders: ['X-Request-Id', 'X-Response-Time'],
    credentials: true,
    maxAge: 86400,
  });

  app.useWebSocketAdapter(new IoAdapter(app));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new ResponseTransformInterceptor(),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle(
      configService.get<string>(
        'SWAGGER_TITLE',
        'Pharmacy Management API',
      ),
    )
    .setDescription(
      configService.get<string>(
        'SWAGGER_DESCRIPTION',
        'Enterprise Pharmacy Management SaaS REST API with multi-tenancy, JWT authentication, and role-based access control',
      ),
    )
    .setVersion(configService.get<string>('SWAGGER_VERSION', '1.0'))
    .setContact(
      'Support Team',
      'https://pharmacy.example.com/support',
      'support@pharmacy.example.com',
    )
    .setLicense('MIT', 'https://opensource.org/licenses/MIT')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: 'Enter JWT access token',
        in: 'header',
      },
      'JWT-auth',
    )
    .addApiKey(
      {
        type: 'apiKey',
        name: 'X-Tenant-Id',
        in: 'header',
        description: 'Tenant identifier (UUID or slug)',
      },
      'X-Tenant-Id',
    )
    .addServer(
      'http://localhost:3000',
      'Local development',
    )
    .addServer(
      'https://{tenant}.api.pharmacy.example.com',
      'Production — Tenant subdomain',
      {
        tenant: {
          default: 'demo',
          description: 'Tenant slug',
        },
      },
    )
    .addTag('Auth', 'Authentication endpoints')
    .addTag('Tenants', 'Tenant management')
    .addTag('Users', 'User management')
    .addTag('RBAC — Roles & Permissions', 'Role-based access control')
    .addTag('Medicines', 'Medicine catalog management')
    .addTag('Inventory', 'Inventory and stock management')
    .addTag('Purchases', 'Purchase order management')
    .addTag('Sales', 'Sales and transactions')
    .addTag('Suppliers', 'Supplier management')
    .addTag('Customers', 'Customer management')
    .addTag('Reports', 'Reports and analytics')
    .addTag('Notifications', 'Notification management')
    .addTag('Audit Logs', 'Audit trail')
    .addTag('Webhooks', 'Webhook management')
    .addTag('i18n — Translations', 'Internationalization')
    .addTag('Health', 'Health checks')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(
    configService.get<string>('app.swaggerPath', 'api/docs'),
    app,
    document,
    {
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'none',
        filter: true,
        showRequestDuration: true,
        defaultModelsExpandDepth: -1,
      },
      customSiteTitle: 'Pharmacy Management API — Swagger',
      jsonDocumentUrl: '/api/docs.json',
    },
  );

  const port = configService.get<number>('app.port', 3000);
  await app.listen(port, '0.0.0.0');

  logger.log('='.repeat(60));
  logger.log(`🚀 Application running on:   http://0.0.0.0:${port}`);
  logger.log(`📚 Swagger docs:             http://0.0.0.0:${port}/${configService.get<string>('app.swaggerPath', 'api/docs')}`);
  logger.log(`❤️  Health check:             http://0.0.0.0:${port}/health`);
  logger.log(`📦 API prefix:               /${configService.get<string>('app.apiPrefix', 'api/v1')}`);
  logger.log(`🌍 Environment:              ${configService.get<string>('app.nodeEnv', 'development')}`);
  logger.log('='.repeat(60));
}

bootstrap().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});
