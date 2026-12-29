import { Module, type DynamicModule } from '@nestjs/common';
import { Database } from './database/database.js';
import { HealthController } from './modules/health/health.controller.js';

@Module({ controllers: [HealthController] })
export class AppModule {
  static configure(databaseUrl?: string): DynamicModule {
    return {
      module: AppModule,
      providers: [
        { provide: Database, useFactory: () => new Database(databaseUrl) },
      ],
    };
  }
}
