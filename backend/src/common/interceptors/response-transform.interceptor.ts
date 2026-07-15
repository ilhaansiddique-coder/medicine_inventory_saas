import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
  meta?: Record<string, unknown>;
  timestamp: string;
  requestId?: string;
}

@Injectable()
export class ResponseTransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    const request = context.switchToHttp().getRequest();
    const requestId = request.requestId as string | undefined;

    return next.handle().pipe(
      map((data) => {
        const response = context.switchToHttp().getResponse();

        if (data && typeof data === 'object') {
          const obj = data as Record<string, unknown>;
          const message = (obj.message as string) || 'Success';
          const responseData =
            obj.data !== undefined ? obj.data : obj;
          const meta =
            obj.meta !== undefined
              ? (obj.meta as Record<string, unknown>)
              : undefined;

          if (meta) {
            return {
              success: true,
              statusCode: response.statusCode,
              message,
              data: responseData as T,
              meta,
              timestamp: new Date().toISOString(),
              ...(requestId ? { requestId } : {}),
            };
          }

          return {
            success: true,
            statusCode: response.statusCode,
            message,
            data: responseData as T,
            timestamp: new Date().toISOString(),
            ...(requestId ? { requestId } : {}),
          };
        }

        return {
          success: true,
          statusCode: response.statusCode,
          message: 'Success',
          data: data as T,
          timestamp: new Date().toISOString(),
          ...(requestId ? { requestId } : {}),
        };
      }),
    );
  }
}
