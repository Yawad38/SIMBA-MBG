/**
 * Deterministic eligibility rules for the SIMBA MBG demo.
 *
 * Eligibility is NOT a computer-vision problem. It is a rules engine so the
 * decision can be explained, tested, and audited.
 *
 * Active demo policy (rule version 2026.1):
 *  - student account is active
 *  - desil is within 1..4
 *  - school is active
 *  - school has an active SPPG
 *  - NISN is unique
 */

export const ELIGIBILITY_RULE_VERSION = "2026.1";
export const MAX_ELIGIBLE_DESIL = 4;

export type EligibilityRuleCode =
  | "STUDENT_ACTIVE"
  | "DESIL_WITHIN_COVERAGE"
  | "SCHOOL_ACTIVE"
  | "SPPG_ACTIVE"
  | "NISN_UNIQUE";

export type EligibilityRuleResult = {
  code: EligibilityRuleCode;
  label: string;
  passed: boolean;
  detail: string;
};

export type EligibilityInput = {
  isActive: boolean;
  desil: number;
  schoolActive: boolean;
  sppgActive: boolean;
  duplicateNisn?: boolean;
};

export type EligibilityResult = {
  eligible: boolean;
  rule_version: string;
  max_eligible_desil: number;
  rules: EligibilityRuleResult[];
  failed_rules: EligibilityRuleCode[];
  reasons: string[];
};

export function evaluateEligibility(input: EligibilityInput): EligibilityResult {
  const rules: EligibilityRuleResult[] = [
    {
      code: "STUDENT_ACTIVE",
      label: "Siswa aktif",
      passed: input.isActive,
      detail: input.isActive ? "Siswa berstatus aktif." : "Siswa tidak aktif atau sudah dinonaktifkan.",
    },
    {
      code: "DESIL_WITHIN_COVERAGE",
      label: "Desil dalam cakupan",
      passed:
        Number.isInteger(input.desil) &&
        input.desil >= 1 &&
        input.desil <= MAX_ELIGIBLE_DESIL,
      detail: `Desil ${input.desil}; cakupan demo 1-${MAX_ELIGIBLE_DESIL}.`,
    },
    {
      code: "SCHOOL_ACTIVE",
      label: "Sekolah aktif",
      passed: input.schoolActive,
      detail: input.schoolActive ? "Sekolah berstatus aktif." : "Sekolah tidak aktif.",
    },
    {
      code: "SPPG_ACTIVE",
      label: "SPPG aktif",
      passed: input.sppgActive,
      detail: input.sppgActive ? "SPPG pemasok aktif." : "Sekolah belum memiliki SPPG aktif.",
    },
    {
      code: "NISN_UNIQUE",
      label: "NISN unik",
      passed: !input.duplicateNisn,
      detail: input.duplicateNisn ? "NISN terdeteksi ganda." : "NISN tidak ganda.",
    },
  ];

  const failed = rules.filter((rule) => !rule.passed);
  return {
    eligible: failed.length === 0,
    rule_version: ELIGIBILITY_RULE_VERSION,
    max_eligible_desil: MAX_ELIGIBLE_DESIL,
    rules,
    failed_rules: failed.map((rule) => rule.code),
    reasons: failed.map((rule) => rule.detail),
  };
}
