import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validEvidence,
  bases,
  type Approval,
} from '../src/modules/patient-access/dto.js';
import { PatientAccessService } from '../src/modules/patient-access/service.js';
import { Database } from '../src/database/database.js';

test('only complete in-person evidence for each relationship', () => {
  for (const relationship of Object.keys(bases) as Approval['relationship'][]) {
    const basis = bases[relationship];
    const d = {
      patientId: '',
      relationship,
      basis,
      identity: 'VERIFIED',
      method: 'IN_PERSON',
      relationshipCheck: 'VERIFIED',
      patientMatch: 'VERIFIED',
      consent: basis === 'CONSENT' ? 'VERIFIED' : 'NOT_APPLICABLE',
      authority: ['PARENT', 'LEGAL_GUARDIAN'].includes(relationship)
        ? 'VERIFIED'
        : 'NOT_APPLICABLE',
    };
    assert.ok(validEvidence(d));
    for (const field of [
      'method',
      'identity',
      'relationshipCheck',
      'patientMatch',
      'consent',
      'authority',
      'basis',
    ] as const) {
      for (const value of ['NOT_APPLICABLE', 'NOT_VERIFIED', 'VERIFIED', ''])
        if (d[field] !== value)
          assert.ok(!validEvidence({ ...d, [field]: value }));
    }
  }
});
test('unapproved capabilities fail closed before any query', async () => {
  await assert.rejects(
    new PatientAccessService(new Database()).requirePatientAccess(
      '',
      '',
      '',
      'BOOK',
    ),
    { status: 403 },
  );
});
