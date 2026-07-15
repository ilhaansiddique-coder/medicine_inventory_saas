import { Module, OnModuleInit } from '@nestjs/common';
import { I18nService } from './i18n.service';
import { I18nController } from './i18n.controller';

@Module({
  controllers: [I18nController],
  providers: [
    I18nService,
    {
      provide: 'I18N_SEEDER',
      useFactory: (service: I18nService) => {
        service.init().catch((err) => {
          console.error('I18n seeding failed:', err);
        });
        return {};
      },
      inject: [I18nService],
    },
  ],
  exports: [I18nService],
})
export class I18nModule {}
