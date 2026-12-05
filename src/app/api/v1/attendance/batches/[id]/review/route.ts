import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";

const reviewSchema = z.object({
  student_id: z.string().uuid(),
  status: z.enum(["PRESENT", "SICK", "EXCUSED", "ABSENT"]),
  note: z.string().trim().min(1).max(80),
  face_index: z.number().int().positive().nullable().optional(),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["HOMEROOM_TEACHER"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");
  const body = await request.json().catch(() => null);
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) return apiError(422, "VALIDATION_ERROR", "Keputusan review tidak valid.", parsed.error.flatten());
  if (parsed.data.status !== "PRESENT" && parsed.data.face_index != null) {
    return apiError(422, "FACE_ASSIGNMENT_STATUS_INVALID", "Nomor wajah hanya dapat ditautkan pada status hadir.");
  }
  const schoolId = user.schoolId;
  if (!schoolId) return apiError(403, "FORBIDDEN", "Tenant sekolah tidak ditemukan.");

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
    const batch = await tx.attendanceBatch.findFirst({
      where: { id, class: { homeroomTeacherId: user.id }, schoolId },
    });
    if (!batch) return { error: "NOT_FOUND" as const };
    if (batch.status === "VERIFIED") return { error: "ATTENDANCE_LOCKED" as const };

    const record = await tx.attendanceRecord.findFirst({
      where: { batchId: batch.id, studentId: parsed.data.student_id },
    });
    if (!record) return { error: "RECORD_NOT_FOUND" as const };

    const faceIndex = parsed.data.status !== "PRESENT"
      ? null
      : parsed.data.face_index === undefined
        ? record.faceIndex
        : parsed.data.face_index;
    if (faceIndex !== null && faceIndex > batch.totalFacesDetected) {
      return { error: "INVALID_FACE_INDEX" as const };
    }
    if (faceIndex !== null) {
      const assigned = await tx.attendanceRecord.findFirst({
        where: {
          batchId: batch.id,
          faceIndex,
          studentId: { not: record.studentId },
        },
      });
      if (assigned) return { error: "FACE_ALREADY_ASSIGNED" as const };
    }

    const updated = await tx.attendanceRecord.update({
      where: { id: record.id },
      data: {
        status: parsed.data.status,
        method: "MANUAL",
        faceIndex,
        note: parsed.data.note,
        verifiedById: user.id,
        verifiedAt: new Date(),
      },
    });
    const totalMatched = await tx.attendanceRecord.count({
      where: { batchId: batch.id, faceIndex: { not: null } },
    });
    await tx.attendanceBatch.update({
      where: { id: batch.id },
      data: {
        totalMatched,
        totalUnidentified: Math.max(batch.totalFacesDetected - totalMatched, 0),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "ATTENDANCE_REVIEWED",
        entityType: "AttendanceRecord",
        entityId: updated.id,
        before: { status: record.status, face_index: record.faceIndex, note: record.note },
        after: { status: updated.status, face_index: updated.faceIndex, note: updated.note, method: "MANUAL" },
      },
    });
      const updatedBatch = await tx.attendanceBatch.findUniqueOrThrow({
        where: { id: batch.id },
        select: { totalMatched: true, totalUnidentified: true },
      });
      return { updated, updatedBatch };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return apiError(409, "FACE_ALREADY_ASSIGNED", "Wajah tersebut sudah ditautkan ke siswa lain.");
    }
    throw error;
  }

  if ("error" in result) {
    if (result.error === "NOT_FOUND") return apiError(404, "NOT_FOUND", "Batch tidak ditemukan.");
    if (result.error === "RECORD_NOT_FOUND") return apiError(404, "NOT_FOUND", "Record siswa tidak ditemukan dalam batch.");
    if (result.error === "ATTENDANCE_LOCKED") return apiError(409, "ATTENDANCE_LOCKED", "Batch yang sudah final tidak boleh diubah.");
    if (result.error === "INVALID_FACE_INDEX") return apiError(422, "INVALID_FACE_INDEX", "Nomor wajah tidak ada dalam hasil deteksi batch.");
    return apiError(409, "FACE_ALREADY_ASSIGNED", "Wajah tersebut sudah ditautkan ke siswa lain.");
  }

  return success({
    id: result.updated.id,
    status: result.updated.status,
    method: result.updated.method,
    face_index: result.updated.faceIndex,
    note: result.updated.note,
    total_matched: result.updatedBatch.totalMatched,
    total_unidentified: result.updatedBatch.totalUnidentified,
  });
}
