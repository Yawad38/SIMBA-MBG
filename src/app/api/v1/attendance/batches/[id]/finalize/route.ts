import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["HOMEROOM_TEACHER"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");
  if (!user.schoolId) return apiError(403, "FORBIDDEN", "Tenant sekolah tidak ditemukan.");

  const batch = await prisma.attendanceBatch.findFirst({
    where: { id, class: { homeroomTeacherId: user.id }, schoolId: user.schoolId },
    include: { records: true },
  });
  if (!batch) return apiError(404, "NOT_FOUND", "Batch tidak ditemukan.");
  const unresolved = batch.records.filter((record) => record.status === "UNKNOWN" || record.status === "PENDING_REVIEW");
  if (unresolved.length) return apiError(422, "ATTENDANCE_NOT_READY", "Masih ada data presensi yang belum ditinjau.", { unresolved: unresolved.length });

  const present = batch.records.filter((record) => record.status === "PRESENT").length;
  const excused = batch.records.filter((record) => record.status === "EXCUSED").length;
  const sick = batch.records.filter((record) => record.status === "SICK").length;
  const absent = batch.records.filter((record) => record.status === "ABSENT").length;
  const updated = await prisma.attendanceBatch.update({
    where: { id: batch.id },
    data: { status: "VERIFIED", reviewedById: user.id },
  });
  await prisma.auditLog.create({
    data: { actorId: user.id, action: "ATTENDANCE_FINALIZED", entityType: "AttendanceBatch", entityId: batch.id, before: { status: batch.status }, after: { status: "VERIFIED", present, excused, sick, absent } },
  });
  return success({
    id: updated.id,
    status: updated.status,
    cv_mode: updated.simulation ? "simulated" : "real_detection",
    totals: { present, excused, sick, absent },
  });
}
