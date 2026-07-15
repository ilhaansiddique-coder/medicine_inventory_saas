import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { RequestWithTenant } from '../types';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<RequestWithTenant>();
    const { method, originalUrl, ip } = request;
    const requestId = (request.requestId as string) || 'unknown';
    const tenantId = request.tenant?.tenantId || 'no-tenant';
    const userAgent = (request.headers['user-agent'] as string) || '-';
    const startAt = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const response = context.switchToHttp().getResponse();
          const duration = Date.now() - startAt;
          this.logger.log(
            `${method} ${originalUrl} ${response.statusCode} ${duration}ms [tenant:${tenantId}] [req:${requestId}] [ua:${userAgent.substring(0, 64)}]`,
          );
        },
        error: (error) => {
          const duration = Date.now() - startAt;
          const status = error.status || error.statusCode || 500;
          this.logger.error(
            `${method} ${originalUrl} ${status} ${duration}ms [tenant:${tenantId}] [req:${requestId}] - ${error.message}`,
          );
        },
      }),
    );
  }
}
