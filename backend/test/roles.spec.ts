import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClinicGuard, RequireRoles } from '../src/modules/roles/controller.js';
import type { RolesService } from '../src/modules/roles/service.js';

test('clinic guard denies undecorated routes and uses only server identity and required roles', async () => {
  class Example {
    denied() {}
    @RequireRoles('DOCTOR', 'ADMIN') allowed() {}
  }
  const clinicId = '11111111-1111-4111-8111-111111111111';
  const req = {
    user: { id: 'verified' },
    params: { clinicId },
    body: { actorId: 'other', roles: ['ADMIN'] },
  };
  const guard = new ClinicGuard(
    {
      check: async (ctx: unknown, roles: unknown) => {
        assert.deepEqual(ctx, { actorId: 'verified', clinicId });
        assert.deepEqual(roles, ['DOCTOR', 'ADMIN']);
      },
    } as unknown as RolesService,
    new Reflector(),
  );
  const context = (handler: unknown) =>
    ({
      getHandler: () => handler,
      getClass: () => Example,
      switchToHttp: () => ({ getRequest: () => req }),
    }) as unknown as ExecutionContext;
  await assert.rejects(
    guard.canActivate(context(Example.prototype.denied)),
    ForbiddenException,
  );
  assert.equal(
    await guard.canActivate(context(Example.prototype.allowed)),
    true,
  );
});
