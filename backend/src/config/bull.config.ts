import { registerAs } from '@nestjs/config';

export default registerAs('bull', () => ({
  redis: {
    host: process.env.BULL_REDIS_HOST || process.env.REDIS_HOST || 'localhost',
    port: parseInt(
      process.env.BULL_REDIS_PORT || process.env.REDIS_PORT || '6379',
      10,
    ),
    password:
      process.env.BULL_REDIS_PASSWORD ||
      process.env.REDIS_PASSWORD ||
      undefined,
    db: parseInt(process.env.BULL_REDIS_DB || '1', 10),
  },
  defaultJobOptions: {
    removeOnComplete: {
      age: 3600 * 24,
      count: 1000,
    },
    removeOnFail: {
      age: 3600 * 24 * 7,
    },
    attempts: 3,
    backoff: {
      type: 'exponential' as const,
      delay: 1000,
    },
  },
}));
