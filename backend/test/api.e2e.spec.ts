import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Body, Controller, Post, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import { createApp, contract } from '../src/app.js';
import { readEnvironment } from '../src/common/environment.js';
import { Database } from '../src/database/database.js';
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
  for (const [name, fields] of Object.entries({
    Search: ['page', 'pageSize', 'search', 'sort', 'status'],
    MemberSearchInput: ['page', 'search'],
    Page: ['page', 'pageSize'],
    MemberPageInput: ['page'],
    AppointmentSearch: [
      'code',
      'doctorId',
      'from',
      'page',
      'pageSize',
      'patientId',
      'period',
      'status',
      'to',
    ],
    ScheduleExceptionInput: ['intervals', 'kind', 'version'],
    Choices: ['page', 'pageSize', 'patientId', 'search'],
    MoveSlots: ['date', 'doctorId'],
    Availability: ['date', 'doctorId', 'patientId', 'serviceId'],
    DailyQuery: ['date', 'doctorId', 'search', 'source', 'status', 'view'],
    Preview: ['date', 'durationMinutes'],
    Range: ['date', 'days'],
  })) {
    const schema = document.components?.schemas?.[name];
    assert.ok(schema && 'properties' in schema);
    assert.deepEqual(Object.keys(schema.properties ?? {}).sort(), fields);
  }
  assert.deepEqual(Object.keys(document.paths).sort(), [
    '/api/v1/auth/me',
    '/api/v1/clinics',
    '/api/v1/clinics/{clinicId}/appointments',
    '/api/v1/clinics/{clinicId}/appointments/audit',
    '/api/v1/clinics/{clinicId}/appointments/availability',
    '/api/v1/clinics/{clinicId}/appointments/clinical/open',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{encounterId}/plans',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{encounterId}/plans/options',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{encounterId}/plans/{id}',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{id}',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{id}/addenda',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{id}/draft',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{id}/history',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{id}/procedures',
    '/api/v1/clinics/{clinicId}/appointments/clinical/{id}/sign',
    '/api/v1/clinics/{clinicId}/appointments/daily-schedule',
    '/api/v1/clinics/{clinicId}/appointments/detail/{id}',
    '/api/v1/clinics/{clinicId}/appointments/doctors',
    '/api/v1/clinics/{clinicId}/appointments/filter-doctors',
    '/api/v1/clinics/{clinicId}/appointments/services',
    '/api/v1/clinics/{clinicId}/appointments/walk-ins',
    '/api/v1/clinics/{clinicId}/appointments/walk-ins/{id}/assign',
    '/api/v1/clinics/{clinicId}/appointments/walk-ins/{id}/complete',
    '/api/v1/clinics/{clinicId}/appointments/walk-ins/{id}/history',
    '/api/v1/clinics/{clinicId}/appointments/walk-ins/{id}/reassign',
    '/api/v1/clinics/{clinicId}/appointments/walk-ins/{id}/start',
    '/api/v1/clinics/{clinicId}/appointments/walk-ins/{id}/unassign',
    '/api/v1/clinics/{clinicId}/appointments/walk-ins/{id}/void',
    '/api/v1/clinics/{clinicId}/appointments/{id}/cancel',
    '/api/v1/clinics/{clinicId}/appointments/{id}/check-in',
    '/api/v1/clinics/{clinicId}/appointments/{id}/complete',
    '/api/v1/clinics/{clinicId}/appointments/{id}/confirm',
    '/api/v1/clinics/{clinicId}/appointments/{id}/history',
    '/api/v1/clinics/{clinicId}/appointments/{id}/no-show',
    '/api/v1/clinics/{clinicId}/appointments/{id}/reject',
    '/api/v1/clinics/{clinicId}/appointments/{id}/reschedule',
    '/api/v1/clinics/{clinicId}/appointments/{id}/reschedule-availability',
    '/api/v1/clinics/{clinicId}/appointments/{id}/reschedule-doctors',
    '/api/v1/clinics/{clinicId}/appointments/{id}/start',
    '/api/v1/clinics/{clinicId}/doctors',
    '/api/v1/clinics/{clinicId}/doctors/{doctorId}/availability',
    '/api/v1/clinics/{clinicId}/doctors/{doctorId}/schedule',
    '/api/v1/clinics/{clinicId}/doctors/{doctorId}/schedule-exceptions/{date}',
    '/api/v1/clinics/{clinicId}/doctors/{doctorId}/weekly-schedule',
    '/api/v1/clinics/{clinicId}/finance/{patientId}',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/allocation',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/allocation-reversal',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/audit',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/deposit',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/deposit-refund',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/deposit-reversal',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/history',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/payment',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/payment-refund',
    '/api/v1/clinics/{clinicId}/finance/{patientId}/payment-reversal',
    '/api/v1/clinics/{clinicId}/invoices',
    '/api/v1/clinics/{clinicId}/invoices/procedures/{patientId}',
    '/api/v1/clinics/{clinicId}/invoices/{id}',
    '/api/v1/clinics/{clinicId}/invoices/{id}/audit',
    '/api/v1/clinics/{clinicId}/members',
    '/api/v1/clinics/{clinicId}/members/{memberId}',
    '/api/v1/clinics/{clinicId}/members/{memberId}/roles',
    '/api/v1/clinics/{clinicId}/members/{memberId}/roles/{role}',
    '/api/v1/clinics/{clinicId}/members/{memberId}/status',
    '/api/v1/clinics/{clinicId}/patient-access/{id}/revoke',
    '/api/v1/clinics/{clinicId}/patient-link-requests',
    '/api/v1/clinics/{clinicId}/patient-link-requests/{id}',
    '/api/v1/clinics/{clinicId}/patient-link-requests/{id}/approve',
    '/api/v1/clinics/{clinicId}/patient-link-requests/{id}/events',
    '/api/v1/clinics/{clinicId}/patient-link-requests/{id}/expire',
    '/api/v1/clinics/{clinicId}/patient-link-requests/{id}/question',
    '/api/v1/clinics/{clinicId}/patient-link-requests/{id}/reject',
    '/api/v1/clinics/{clinicId}/patients',
    '/api/v1/clinics/{clinicId}/patients/check-duplicates',
    '/api/v1/clinics/{clinicId}/patients/{id}/access',
    '/api/v1/clinics/{clinicId}/patients/{patientId}',
    '/api/v1/clinics/{clinicId}/patients/{patientId}/archive',
    '/api/v1/clinics/{clinicId}/patients/{patientId}/audit-logs',
    '/api/v1/clinics/{clinicId}/patients/{patientId}/restore',
    '/api/v1/clinics/{clinicId}/reports',
    '/api/v1/clinics/{clinicId}/role-audit-logs',
    '/api/v1/clinics/{clinicId}/schedule-audit-logs',
    '/api/v1/clinics/{clinicId}/scheduling-settings',
    '/api/v1/clinics/{clinicId}/service-categories',
    '/api/v1/clinics/{clinicId}/service-categories/{id}',
    '/api/v1/clinics/{clinicId}/service-categories/{id}/archive',
    '/api/v1/clinics/{clinicId}/service-categories/{id}/audit-logs',
    '/api/v1/clinics/{clinicId}/service-categories/{id}/restore',
    '/api/v1/clinics/{clinicId}/services',
    '/api/v1/clinics/{clinicId}/services/{id}',
    '/api/v1/clinics/{clinicId}/services/{id}/archive',
    '/api/v1/clinics/{clinicId}/services/{id}/audit-logs',
    '/api/v1/clinics/{clinicId}/services/{id}/price-history',
    '/api/v1/clinics/{clinicId}/services/{id}/restore',
    '/api/v1/environment',
    '/api/v1/health',
    '/api/v1/health/ready',
    '/api/v1/me/appointments',
    '/api/v1/me/appointments/availability',
    '/api/v1/me/appointments/detail/{id}',
    '/api/v1/me/appointments/doctors',
    '/api/v1/me/appointments/patients',
    '/api/v1/me/appointments/services',
    '/api/v1/me/appointments/{id}/cancel',
    '/api/v1/me/appointments/{id}/history',
    '/api/v1/me/appointments/{id}/reschedule',
    '/api/v1/me/appointments/{id}/reschedule-availability',
    '/api/v1/me/appointments/{id}/reschedule-doctors',
    '/api/v1/me/patient-access/{id}/relinquish',
    '/api/v1/me/patients',
    '/api/v1/me/patients/{clinicId}/{id}',
    '/api/v1/notifications',
    '/api/v1/notifications/devices',
    '/api/v1/notifications/devices/remove',
    '/api/v1/notifications/preferences',
    '/api/v1/notifications/read-all',
    '/api/v1/notifications/unread',
    '/api/v1/notifications/{id}/destination',
    '/api/v1/notifications/{id}/read',
    '/api/v1/patient-link-requests',
    '/api/v1/patient-link-requests/{id}',
    '/api/v1/patient-link-requests/{id}/cancel',
    '/api/v1/patient-link-requests/{id}/respond',
    '/api/v1/staff',
    '/api/v1/staff/workspace/access/list',
    '/api/v1/staff/workspace/access/{id}/approve',
    '/api/v1/staff/workspace/access/{id}/detail',
    '/api/v1/staff/workspace/access/{id}/events',
    '/api/v1/staff/workspace/access/{id}/expire',
    '/api/v1/staff/workspace/access/{id}/grants',
    '/api/v1/staff/workspace/access/{id}/question',
    '/api/v1/staff/workspace/access/{id}/reject',
    '/api/v1/staff/workspace/access/{id}/revoke',
    '/api/v1/staff/workspace/appointments/audit',
    '/api/v1/staff/workspace/appointments/availability',
    '/api/v1/staff/workspace/appointments/create',
    '/api/v1/staff/workspace/appointments/daily',
    '/api/v1/staff/workspace/appointments/doctors',
    '/api/v1/staff/workspace/appointments/filter-doctors',
    '/api/v1/staff/workspace/appointments/list',
    '/api/v1/staff/workspace/appointments/services',
    '/api/v1/staff/workspace/appointments/walk-ins/create',
    '/api/v1/staff/workspace/appointments/walk-ins/list',
    '/api/v1/staff/workspace/appointments/walk-ins/{id}/assign',
    '/api/v1/staff/workspace/appointments/walk-ins/{id}/complete',
    '/api/v1/staff/workspace/appointments/walk-ins/{id}/history',
    '/api/v1/staff/workspace/appointments/walk-ins/{id}/reassign',
    '/api/v1/staff/workspace/appointments/walk-ins/{id}/start',
    '/api/v1/staff/workspace/appointments/walk-ins/{id}/unassign',
    '/api/v1/staff/workspace/appointments/walk-ins/{id}/void',
    '/api/v1/staff/workspace/appointments/{id}/cancel',
    '/api/v1/staff/workspace/appointments/{id}/check-in',
    '/api/v1/staff/workspace/appointments/{id}/complete',
    '/api/v1/staff/workspace/appointments/{id}/confirm',
    '/api/v1/staff/workspace/appointments/{id}/detail',
    '/api/v1/staff/workspace/appointments/{id}/history',
    '/api/v1/staff/workspace/appointments/{id}/no-show',
    '/api/v1/staff/workspace/appointments/{id}/reject',
    '/api/v1/staff/workspace/appointments/{id}/reschedule',
    '/api/v1/staff/workspace/appointments/{id}/reschedule-availability',
    '/api/v1/staff/workspace/appointments/{id}/reschedule-doctors',
    '/api/v1/staff/workspace/appointments/{id}/start',
    '/api/v1/staff/workspace/billing/command',
    '/api/v1/staff/workspace/billing/list',
    '/api/v1/staff/workspace/billing/{id}/audit',
    '/api/v1/staff/workspace/billing/{id}/detail',
    '/api/v1/staff/workspace/billing/{id}/finance/allocation',
    '/api/v1/staff/workspace/billing/{id}/finance/allocation-reversal',
    '/api/v1/staff/workspace/billing/{id}/finance/audit',
    '/api/v1/staff/workspace/billing/{id}/finance/deposit',
    '/api/v1/staff/workspace/billing/{id}/finance/deposit-refund',
    '/api/v1/staff/workspace/billing/{id}/finance/deposit-reversal',
    '/api/v1/staff/workspace/billing/{id}/finance/history',
    '/api/v1/staff/workspace/billing/{id}/finance/payment',
    '/api/v1/staff/workspace/billing/{id}/finance/payment-refund',
    '/api/v1/staff/workspace/billing/{id}/finance/payment-reversal',
    '/api/v1/staff/workspace/billing/{id}/finance/summary',
    '/api/v1/staff/workspace/billing/{id}/procedures',
    '/api/v1/staff/workspace/categories/create',
    '/api/v1/staff/workspace/categories/list',
    '/api/v1/staff/workspace/categories/{id}/archive',
    '/api/v1/staff/workspace/categories/{id}/detail',
    '/api/v1/staff/workspace/categories/{id}/edit',
    '/api/v1/staff/workspace/categories/{id}/history',
    '/api/v1/staff/workspace/categories/{id}/restore',
    '/api/v1/staff/workspace/clinical/open',
    '/api/v1/staff/workspace/clinical/{id}/addenda',
    '/api/v1/staff/workspace/clinical/{id}/detail',
    '/api/v1/staff/workspace/clinical/{id}/draft',
    '/api/v1/staff/workspace/clinical/{id}/history',
    '/api/v1/staff/workspace/clinical/{id}/plans/create',
    '/api/v1/staff/workspace/clinical/{id}/plans/list',
    '/api/v1/staff/workspace/clinical/{id}/plans/options',
    '/api/v1/staff/workspace/clinical/{id}/plans/{plan}/change',
    '/api/v1/staff/workspace/clinical/{id}/plans/{plan}/detail',
    '/api/v1/staff/workspace/clinical/{id}/procedures',
    '/api/v1/staff/workspace/clinical/{id}/sign',
    '/api/v1/staff/workspace/inbox/list',
    '/api/v1/staff/workspace/inbox/read-all',
    '/api/v1/staff/workspace/inbox/unread',
    '/api/v1/staff/workspace/inbox/{id}/destination',
    '/api/v1/staff/workspace/inbox/{id}/read',
    '/api/v1/staff/workspace/members/add',
    '/api/v1/staff/workspace/members/history',
    '/api/v1/staff/workspace/members/list',
    '/api/v1/staff/workspace/members/{id}/detail',
    '/api/v1/staff/workspace/members/{id}/grant',
    '/api/v1/staff/workspace/members/{id}/revoke',
    '/api/v1/staff/workspace/members/{id}/status',
    '/api/v1/staff/workspace/patients/create',
    '/api/v1/staff/workspace/patients/duplicates',
    '/api/v1/staff/workspace/patients/list',
    '/api/v1/staff/workspace/patients/{id}/archive',
    '/api/v1/staff/workspace/patients/{id}/detail',
    '/api/v1/staff/workspace/patients/{id}/edit',
    '/api/v1/staff/workspace/patients/{id}/history',
    '/api/v1/staff/workspace/patients/{id}/restore',
    '/api/v1/staff/workspace/reports',
    '/api/v1/staff/workspace/schedule/audit',
    '/api/v1/staff/workspace/schedule/doctors',
    '/api/v1/staff/workspace/schedule/settings',
    '/api/v1/staff/workspace/schedule/settings/save',
    '/api/v1/staff/workspace/schedule/{id}/preview',
    '/api/v1/staff/workspace/schedule/{id}/read',
    '/api/v1/staff/workspace/schedule/{id}/week',
    '/api/v1/staff/workspace/schedule/{id}/{date}/exception',
    '/api/v1/staff/workspace/schedule/{id}/{date}/remove',
    '/api/v1/staff/workspace/services/create',
    '/api/v1/staff/workspace/services/list',
    '/api/v1/staff/workspace/services/{id}/archive',
    '/api/v1/staff/workspace/services/{id}/detail',
    '/api/v1/staff/workspace/services/{id}/edit',
    '/api/v1/staff/workspace/services/{id}/history',
    '/api/v1/staff/workspace/services/{id}/prices',
    '/api/v1/staff/workspace/services/{id}/restore',
  ]);
  for (const [path, methods] of Object.entries(document.paths)) {
    if (path.startsWith('/api/v1/staff/workspace/')) {
      assert.deepEqual(Object.keys(methods), ['post']);
      const denied = await fetch(url + path.replace('{id}', 'invalid'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(denied.status, 403);
      assert.equal(denied.headers.get('cache-control'), 'private, no-store');
    }
    if (!path.startsWith('/api/v1/notifications')) continue;
    for (const method of Object.keys(methods)) {
      const result = await fetch(url + path.replace('{id}', 'invalid'), {
        method: method.toUpperCase(),
      });
      assert.equal(result.status, 401);
    }
  }
  const probe = await fetch(url + '/api/v1/environment');
  assert.deepEqual(await probe.json(), { environment: 'production' });
  assert.equal(
    (
      await fetch(url + '/api/v1/auth/me', {
        headers: { 'X-PiDental-Environment': 'development' },
      })
    ).status,
    409,
  );
  const response = await fetch(url + '/api/v1/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
  const unavailable = await fetch(url + '/api/v1/health/ready');
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), {
    statusCode: 503,
    code: 'UNAVAILABLE',
    message: 'Service Unavailable',
  });
  assert.equal((await fetch(url + '/api/v1/health')).status, 200);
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

test('readiness recovers without restarting and liveness never queries the database', async (t) => {
  const app = await createApp(readEnvironment({ NODE_ENV: 'test' }));
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const base = (await app.getUrl()) + '/api/v1/health';
  assert.equal((await fetch(base + '/ready')).status, 503);
  const probe = t.mock.method(app.get(Database), 'check', async () => {});
  probe.mock.mockImplementationOnce(async () => {
    throw new Error('private-fixture');
  });
  const failed = await fetch(base + '/ready');
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /private-fixture/);
  assert.equal((await fetch(base)).status, 200);
  const ready = await fetch(base + '/ready');
  assert.equal(ready.status, 200);
  assert.equal(ready.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await ready.json(), { status: 'ready' });
  assert.equal(probe.mock.callCount(), 2);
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
  configureHttp(app, 'test');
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

test('early environment denials receive private headers and fresh server IDs', async (t) => {
  const app = await createApp(
    readEnvironment({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://127.0.0.1:1/unreachable',
    }),
  );
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const ids = new Set();
  for (let i = 0; i < 2; i++) {
    const response = await fetch(await app.getUrl(), {
      headers: {
        'x-pidental-environment': 'wrong',
        'x-request-id': 'untrusted',
      },
    });
    assert.equal(response.status, 409);
    const headers = response.headers;
    assert.equal(headers.get('cache-control'), 'private, no-store');
    assert.equal(headers.get('x-powered-by'), null);
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('referrer-policy'), 'no-referrer');
    const id = headers.get('x-request-id');
    assert.match(id ?? '', /^(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/);
    ids.add(id);
    await response.text();
  }
  assert.equal(ids.size, 2);
});
