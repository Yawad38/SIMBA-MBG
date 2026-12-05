import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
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

  const where: Prisma.AttendanceBatchWhereInput = { id };
  if (user.role === "HOMEROOM_TEACHER") {
    where.class = { homeroomTeacherId: user.id };
  } else if (user.role === "SCHOOL") {
    where.schoolId = user.schoolId ?? "__no_school__";
  }

  const batch = await prisma.attendanceBatch.findFirst({
    where,
    include: {
      class: { select: { id: true, code: true, name: true } },
      school: { select: { id: true, code: true, name: true, isActive: true, sppg: { select: { isActive: true } } } },
      records: {
        include: { student: { select: { id: true, nisn: true, fullName: true, isActive: true, desil: true, eligibilityStatus: true } } },
        orderBy: { student: { nisn: "asc" } },
      },
    },
  });
  if (!batch) return apiError(404, "NOT_FOUND", "Batch presensi tidak ditemukan.");

  const records = batch.records.map((record) => {
    const eligibility = evaluateEligibility({
      isActive: record.student.isActive,
      desil: record.student.desil,
      schoolActive: batch.school.isActive,
      sppgActive: batch.school.sppg?.isActive ?? false,
      duplicateNisn: false,
    });
    return {
      id: record.id,
      student_id: record.student.id,
      nisn: record.student.nisn,
      full_name: record.student.fullName,
      status: record.status,
      method: record.method,
      face_index: record.faceIndex,
      note: record.note,
      eligibility,
    };
  });

  return success({
    id: batch.id,
    code: batch.code,
    status: batch.status,
    attendance_date: batch.attendanceDate.toISOString().slice(0, 10),
    class: batch.class,
    school: batch.school,
    cv_mode: batch.simulation ? "simulated" : "real_detection",
    detector: batch.modelName,
    model_version: batch.modelVersion,
    simulation: batch.simulation,
    total_faces_detected: batch.totalFacesDetected,
    total_matched: batch.totalMatched,
    total_unidentified: batch.totalUnidentified,
    detections: batch.faceDetections,
    records,
  });
}
