import { Module, type DynamicModule } from '@nestjs/common';
import { PersonalController, ReviewController } from './controller.js';
import { PatientAccessService } from './service.js';

@Module({
  controllers: [PersonalController, ReviewController],
  providers: [PatientAccessService],
  exports: [PatientAccessService],
})
export class PatientAccessModule {
  static configure(auth: DynamicModule): DynamicModule {
    return { module: PatientAccessModule, imports: [auth] };
  }
}
