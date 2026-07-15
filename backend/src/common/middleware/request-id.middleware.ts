import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  private readonly logger = new Logger(RequestIdMiddleware.name);

  use(req: Request, res: Response, next: NextFunction) {
    const requestId =
      (req.headers['x-request-id'] as string) || uuidv4();

    (req as any).requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Response-Time', new Date().toISOString());

    next();
  }
}
