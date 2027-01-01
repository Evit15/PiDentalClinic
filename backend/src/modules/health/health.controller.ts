import {
  Controller,
  Inject,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';

import { Database } from '../../database/database.js';

@ApiTags('health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly database: Database) {}

  @Get()
  @ApiOperation({
    operationId: 'getHealthV1',
    summary: 'Process liveness only',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['status'],
      properties: { status: { type: 'string', enum: ['ok'] } },
    },
  })
  health() {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'getReadinessV1',
    summary: 'Check database readiness',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['status'],
      properties: { status: { type: 'string', enum: ['ready'] } },
    },
  })
  @ApiServiceUnavailableResponse({
    description: 'Database unavailable',
    schema: {
      type: 'object',
      required: ['statusCode', 'code', 'message'],
      properties: {
        statusCode: { type: 'integer', example: 503 },
        code: { type: 'string', example: 'UNAVAILABLE' },
        message: { type: 'string', example: 'Service Unavailable' },
      },
    },
  })
  async ready() {
    try {
      await this.database.check();
      return { status: 'ready' };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}

@ApiTags('health')
@Controller({ path: 'environment', version: '1' })
export class EnvironmentController {
  constructor(@Inject('APP_ENV') private readonly environment: string) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'getEnvironmentV1',
    summary: 'Public product environment identity',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['environment'],
      properties: {
        environment: {
          type: 'string',
          enum: ['development', 'production', 'test'],
        },
      },
    },
  })
  identity() {
    return { environment: this.environment };
  }
}
