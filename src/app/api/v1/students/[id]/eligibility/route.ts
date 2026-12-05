import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole } from "@/lib/auth";
import { evaluateEligibility } from "@/lib/eligibility";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["HOMEROOM_TEACHER", "SCHOOL", "BGN"])) {
    return apiError(403, "FORBIDDEN", "Akses ditolak.");
  }

  const where: Prisma.StudentWhereInput = { id, deletedAt: null };
  if (user.role === "HOMEROOM_TEACHER") {
    where.class = { homeroomTeacherId: user.id };
  } else if (user.role === "SCHOOL") {
    where.schoolId = user.schoolId ?? "__no_school__";
  }

  const student = await prisma.student.findFirst({
    where,
    include: {
      class: { select: { id: true, code: true, name: true, homeroomTeacherId: true } },
      school: {
        select: {
          id: true,
          code: true,
          name: true,
          isActive: true,
          sppg: { select: { id: true, code: true, name: true, isActive: true } },
        },
      },
    },
  });
  if (!student) return apiError(404, "NOT_FOUND", "Siswa tidak ditemukan dalam cakupan akses.");

  const duplicateNisn = (await prisma.student.count({
    where: { nisn: student.nisn, deletedAt: null },
  })) > 1;

  const eligibility = evaluateEligibility({
    isActive: student.isActive,
    desil: student.desil,
    schoolActive: student.school.isActive,
    sppgActive: student.school.sppg?.isActive ?? false,
    duplicateNisn,
  });

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "ELIGIBILITY_EVALUATED",
      entityType: "Student",
      entityId: student.id,
      after: {
        eligible: eligibility.eligible,
        failed_rules: eligibility.failed_rules,
        rule_version: eligibility.rule_version,
      },
    },
  });

  const computedStatus = eligibility.eligible ? "ELIGIBLE" : "INELIGIBLE";
  return success({
    student: {
      id: student.id,
      nisn: student.nisn,
      full_name: student.fullName,
      desil: student.desil,
      is_active: student.isActive,
      class: student.class,
      school: {
        id: student.school.id,
        code: student.school.code,
        name: student.school.name,
        is_active: student.school.isActive,
      },
      sppg: student.school.sppg,
    },
    eligibility,
    stored_status: student.eligibilityStatus,
    matches_stored_status: student.eligibilityStatus === computedStatus,
  });
}
