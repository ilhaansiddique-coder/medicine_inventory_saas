import {
  PipeTransform,
  Injectable,
  ArgumentMetadata,
  BadRequestException,
  ValidationPipe as NestValidationPipe,
} from '@nestjs/common';

@Injectable()
export class ValidationPipe extends NestValidationPipe {
  constructor() {
    super({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      exceptionFactory: (errors) => {
        const details = errors.map((error) => {
          const constraints = error.constraints || {};
          const property = error.property;
          const constraintMessages = Object.values(constraints);
          return `${property}: ${constraintMessages.join('; ')}`;
        });

        return new BadRequestException({
          message: 'Validation failed',
          errors: details,
        });
      },
    });
  }
}
