import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import type { readEnvironment } from './common/environment.js';
import { configureHttp } from './common/http.js';

export function contract(app: INestApplication) {
  const options = new DocumentBuilder()
    .setTitle('Pi Dental Clinic API')
    .setVersion('0.17.0')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, options);
}

export async function createApp(
  settings: ReturnType<typeof readEnvironment> & {
    auth?: import('./modules/auth/firebase.js').AuthConfig;
  },
) {
  const app = await NestFactory.create(
    AppModule.configure(settings.databaseUrl, settings.auth, settings.mode),
    { logger: false, abortOnError: false },
  );
  configureHttp(app, settings.mode);
  if (settings.mode === 'development') {
    SwaggerModule.setup('api/docs', app, contract(app));
  }
  return app;
}
