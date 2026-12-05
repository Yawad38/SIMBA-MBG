import test from "node:test";
import assert from "node:assert/strict";
import {
  ELIGIBILITY_RULE_VERSION,
  MAX_ELIGIBLE_DESIL,
  evaluateEligibility,
} from "../src/lib/eligibility";

const base = {
  isActive: true,
  desil: 3,
  schoolActive: true,
  sppgActive: true,
  duplicateNisn: false,
};

test("eligible student passes all rules", () => {
  const result = evaluateEligibility(base);
  assert.equal(result.eligible, true);
  assert.deepEqual(result.failed_rules, []);
  assert.equal(result.rule_version, ELIGIBILITY_RULE_VERSION);
  assert.equal(result.max_eligible_desil, MAX_ELIGIBLE_DESIL);
});

test("desil 5 is outside the demo coverage", () => {
  const result = evaluateEligibility({ ...base, desil: 5 });
  assert.equal(result.eligible, false);
  assert.deepEqual(result.failed_rules, ["DESIL_WITHIN_COVERAGE"]);
  assert.match(result.reasons[0], /Desil 5/);
});

test("inactive student is rejected", () => {
  const result = evaluateEligibility({ ...base, isActive: false });
  assert.equal(result.eligible, false);
  assert.ok(result.failed_rules.includes("STUDENT_ACTIVE"));
});

test("inactive school is rejected", () => {
  const result = evaluateEligibility({ ...base, schoolActive: false });
  assert.equal(result.eligible, false);
  assert.deepEqual(result.failed_rules, ["SCHOOL_ACTIVE"]);
});

test("missing or inactive SPPG is rejected", () => {
  const result = evaluateEligibility({ ...base, sppgActive: false });
  assert.equal(result.eligible, false);
  assert.deepEqual(result.failed_rules, ["SPPG_ACTIVE"]);
});

test("duplicate NISN is rejected", () => {
  const result = evaluateEligibility({ ...base, duplicateNisn: true });
  assert.equal(result.eligible, false);
  assert.deepEqual(result.failed_rules, ["NISN_UNIQUE"]);
});

test("invalid desil values are rejected", () => {
  for (const desil of [0, -1, Number.NaN, 1.5]) {
    const result = evaluateEligibility({ ...base, desil });
    assert.equal(result.eligible, false, `desil ${desil} should fail`);
    assert.ok(result.failed_rules.includes("DESIL_WITHIN_COVERAGE"));
  }
});

test("all failed rules are reported with reasons", () => {
  const result = evaluateEligibility({
    isActive: false,
    desil: 9,
    schoolActive: false,
    sppgActive: false,
    duplicateNisn: true,
  });
  assert.equal(result.eligible, false);
  assert.equal(result.failed_rules.length, 5);
  assert.equal(result.reasons.length, 5);
});
