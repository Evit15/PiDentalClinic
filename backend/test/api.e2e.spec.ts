import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Body, Controller, Post, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import { createApp, contract } from '../src/app.js';
import { readEnvironment } from '../src/common/environment.js';
import { configureHttp } from '../src/common/http.js';

test('production health matches OpenAPI with unreachable DB and no public docs', async (t) => {
  const app = await createApp(
    readEnvironment({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://127.0.0.1:1/unreachable',
    }),
  );
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  const document = contract(app);
  assert.deepEqual(
    document,
    JSON.parse(await readFile('openapi.json', 'utf8')),
  );
  assert.deepEqual(Object.keys(document.paths), ['/api/v1/health']);
  const response = await fetch(url + '/api/v1/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
  for (const path of [
    '/health',
    '/api/v2/health',
    '/api/docs',
    '/api/docs-json',
    '/api/v1/me?key=private-fixture',
  ]) {
    const error = await fetch(url + path);
    assert.equal(error.status, 404);
    assert.deepEqual(await error.json(), {
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Not Found',
    });
  }
});

test('development Swagger UI and JSON describe the versioned route', async (t) => {
  const app = await createApp(readEnvironment({ NODE_ENV: 'development' }));
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  assert.equal((await fetch(url + '/api/docs')).status, 200);
  const result = await fetch(url + '/api/docs-json');
  assert.deepEqual(await result.json(), contract(app));
});

// Test-only routes exercise the production pipeline without adding domain APIs.
class ProbeDto {
  @IsString() value!: string;
}
@Controller('probe')
class Probe {
  @Post() echo(@Body() input: ProbeDto) {
    return input;
  }
  @Get() fail() {
    throw new Error('private-fixture');
  }
}

test('global validation rejects invalid and extra fields and hides exception details', async (t) => {
  const module = await Test.createTestingModule({
    controllers: [Probe],
  }).compile();
  const app = module.createNestApplication({ logger: false });
  configureHttp(app);
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = (await app.getUrl()) + '/api/v1/probe';
  const send = (body: string) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  assert.equal((await send('{"value":"ok"}')).status, 201);
  for (const body of ['{"value":3}', '{"value":"ok","admin":true}', '{']) {
    const res = await send(body);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), {
      statusCode: 400,
      code: 'INVALID_REQUEST',
      message: 'Bad Request',
    });
  }
  const failed = await fetch(url);
  assert.equal(failed.status, 500);
  assert.deepEqual(await failed.json(), {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'Internal Server Error',
  });
});
