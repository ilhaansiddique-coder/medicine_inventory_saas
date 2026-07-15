import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  nodeEnv: (process.env.NODE_ENV || 'development') as 'development' | 'production' | 'test',
  port: parseInt(process.env.PORT || '3000', 10),
  name: process.env.APP_NAME || 'Pharmacy Management API',
  url: process.env.APP_URL || 'http://localhost:3000',
  secret: process.env.APP_SECRET || 'super-secret-key-change-in-production',
  corsOrigins: process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
    : ['http://localhost:3000'],
  throttleTtl: parseInt(process.env.THROTTLE_TTL || '60', 10),
  throttleLimit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
  logLevel: (process.env.LOG_LEVEL || 'debug') as 'debug' | 'verbose' | 'log' | 'warn' | 'error',
  apiPrefix: process.env.API_PREFIX || 'api/v1',
  swaggerPath: process.env.SWAGGER_PATH || 'api/docs',
}));
