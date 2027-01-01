import { DashboardModule } from './modules/staff/dashboard.js';
import { WebBillingModule } from './modules/staff/billing.js';
import { ClinicalWorkspaceModule } from './modules/staff/clinical.js';
import { WebScheduleModule } from './modules/staff/schedule.js';
import { WorkspaceModule } from './modules/staff/workspace.js';
import { NotificationModule } from './modules/notifications/controller.js';
import { ReportModule } from './modules/reports/controller.js';
import { BillingModule } from './modules/billing/controller.js';
import { ClinicalModule } from './modules/clinical/controller.js';
import { ScheduleModule } from './modules/scheduling/controller.js';
import { CatalogModule } from './modules/services/controller.js';
import { AppointmentModule } from './modules/appointments/controller.js';
import { PatientModule } from './modules/patients/patient.module.js';
import { Global, Module, type DynamicModule } from '@nestjs/common';
import { Database } from './database/database.js';
import {
  HealthController,
  EnvironmentController,
} from './modules/health/health.controller.js';
import { AuthModule } from './modules/auth/auth.module.js';
import type { AuthConfig } from './modules/auth/firebase.js';

@Global()
@Module({})
class DatabaseModule {
  static configure(url?: string): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [{ provide: Database, useFactory: () => new Database(url) }],
      exports: [Database],
    };
  }
}

@Module({ controllers: [HealthController, EnvironmentController] })
export class AppModule {
  static configure(
    databaseUrl?: string,
    auth?: AuthConfig,
    mode = 'test',
  ): DynamicModule {
    const identity = AuthModule.configure(auth);
    return {
      module: AppModule,
      providers: [{ provide: 'APP_ENV', useValue: mode }],
      imports: [
        DatabaseModule.configure(databaseUrl),
        PatientModule.configure(identity),
        CatalogModule.configure(identity),
        ScheduleModule.configure(identity),
        AppointmentModule.configure(identity),
        ClinicalModule.configure(identity),
        BillingModule.configure(identity),
        ReportModule.configure(identity),
        NotificationModule.configure(identity),
        WorkspaceModule,
        WebScheduleModule,
        ClinicalWorkspaceModule,
        WebBillingModule,
        DashboardModule,
      ],
    };
  }
}
