import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Examination, validateExam } from '../src/modules/clinical/dto.js';
function exam(
  tooth: number,
  kind = 'CARIES',
  surface?: string,
  dentition = 'MIXED',
) {
  return Object.assign(new Examination(), {
    dentition,
    allergies: [],
    diagnoses: [],
    findings: [{ tooth, kind, surface }],
  });
}
test('FDI quadrants and surface boundaries', () => {
  for (let q = 1; q <= 8; q++) {
    const max = q > 4 ? 5 : 8;
    for (let i = 1; i <= max; i++) {
      const n = q * 10 + i;
      validateExam(exam(n, 'CARIES', i < 4 ? 'INCISAL' : 'OCCLUSAL'));
      assert.throws(() =>
        validateExam(exam(n, 'CARIES', i < 4 ? 'OCCLUSAL' : 'INCISAL')),
      );
      assert.throws(() =>
        validateExam(
          exam(n, 'OTHER', undefined, q > 4 ? 'PERMANENT' : 'PRIMARY'),
        ),
      );
    }
    assert.throws(() => validateExam(exam(q * 10 + max + 1)));
  }
});
test('finding exclusivity and diagnosis validation', () => {
  for (const kind of ['SOUND', 'NOT_ASSESSED', 'MISSING', 'IMPLANT_PRESENT']) {
    const b = exam(11, kind);
    validateExam(b);
    b.findings.push(...exam(11).findings);
    assert.throws(() => validateExam(b));
  }
  assert.throws(() =>
    validateExam({
      ...exam(11),
      diagnoses: [{ tooth: 99, description: 'Test', uncertain: true }],
    }),
  );
});
test('explicit allergy confirmation and reported substances', () => {
  const b = exam(11);
  b.allergyConfirmed = true;
  assert.throws(() => validateExam(b));
  for (const allergyStatus of ['NONE', 'UNKNOWN']) {
    validateExam({ ...b, allergyStatus });
    assert.throws(() =>
      validateExam({ ...b, allergyStatus, allergies: [{ substance: 'Test' }] }),
    );
  }
});
