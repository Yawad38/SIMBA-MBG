import { NextRequest } from "next/server";
import { z } from "zod";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";
import { CvServiceError, detectFaces } from "@/lib/cv";
import { evaluateEligibility } from "@/lib/eligibility";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  class_id: z.string().uuid(),
  attendance_date: z.string().refine((value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  }),
});

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["HOMEROOM_TEACHER", "SCHOOL", "BGN"])) {
    return apiError(403, "FORBIDDEN", "Akses ditolak.");
  }

  const date = request.nextUrl.searchParams.get("attendance_date");
  const where: Record<string, unknown> =
    user.role === "HOMEROOM_TEACHER"
      ? { class: { homeroomTeacherId: user.id }, ...(date ? { attendanceDate: new Date(`${date}T00:00:00Z`) } : {}) }
      : user.role === "SCHOOL"
        ? { schoolId: user.schoolId, ...(date ? { attendanceDate: new Date(`${date}T00:00:00Z`) } : {}) }
        : date ? { attendanceDate: new Date(`${date}T00:00:00Z`) } : {};

  const page = Math.max(1, Math.min(1000, Number(request.nextUrl.searchParams.get("page") ?? 1)));
  const take = Math.max(1, Math.min(200, Number(request.nextUrl.searchParams.get("take") ?? 50)));
  const skip = (page - 1) * take;

  const [batches] = await Promise.all([
    prisma.attendanceBatch.findMany({
      where,
      include: {
        class: { select: { id: true, code: true, name: true } },
        school: { select: { id: true, code: true, name: true } },
        records: { select: { status: true } },
      },
      orderBy: { attendanceDate: "desc" },
      skip,
      take,
    }),
  ]);
  const total = await prisma.attendanceBatch.count({ where });
  return success(batches.map((batch) => ({
    id: batch.id,
    code: batch.code,
    status: batch.status,
    attendance_date: batch.attendanceDate.toISOString().slice(0, 10),
    class: batch.class,
    school: batch.school,
    cv_mode: batch.simulation ? "simulated" : "real_detection",
    model_name: batch.modelName,
    model_version: batch.modelVersion,
    simulation: batch.simulation,
    totals: {
      present: batch.records.filter((record) => record.status === "PRESENT").length,
      sick: batch.records.filter((record) => record.status === "SICK").length,
      excused: batch.records.filter((record) => record.status === "EXCUSED").length,
      absent: batch.records.filter((record) => record.status === "ABSENT").length,
      pending: batch.records.filter((record) => record.status === "PENDING_REVIEW" || record.status === "UNKNOWN").length,
    },
  })), {
    total,
    page,
    take,
    count: batches.length,
    hasMore: skip + batches.length < total,
  });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["HOMEROOM_TEACHER"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");
  const idempotencyKey = request.headers.get("idempotency-key");
  if (!idempotencyKey) return apiError(400, "VALIDATION_ERROR", "Header Idempotency-Key wajib diisi.");

  const form = await request.formData().catch(() => null);
  if (!form) return apiError(400, "VALIDATION_ERROR", "Form data tidak valid.");
  const parsed = createSchema.safeParse({
    class_id: form.get("class_id"),
    attendance_date: form.get("attendance_date"),
  });
  if (!parsed.success) return apiError(422, "VALIDATION_ERROR", "Data yang dikirim tidak valid.", parsed.error.flatten());
  const image = form.get("image");
  if (!(image instanceof File)) return apiError(400, "VALIDATION_ERROR", "Berkas gambar wajib diunggah.");
  if (!ALLOWED_TYPES.has(image.type)) {
    return apiError(415, "UNSUPPORTED_MEDIA_TYPE", "Gunakan gambar JPEG, PNG, atau WebP.");
  }
  if (image.size === 0) return apiError(400, "VALIDATION_ERROR", "Berkas gambar kosong.");
  if (image.size > MAX_IMAGE_BYTES) return apiError(413, "PAYLOAD_TOO_LARGE", "Ukuran gambar maksimal 10 MB.");
  if (!user.schoolId) return apiError(403, "FORBIDDEN", "Tenant sekolah tidak ditemukan.");

  const imageBytes = new Uint8Array(await image.arrayBuffer());
  const imageHash = createHash("sha256").update(imageBytes).digest("hex");
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ ...parsed.data, imageHash }))
    .digest("hex");
  const existingKey = await prisma.idempotencyKey.findUnique({
    where: { key_scope: { key: idempotencyKey, scope: "attendance_batch" } },
  });
  if (existingKey) {
    if (existingKey.payloadHash !== payloadHash) return apiError(409, "IDEMPOTENCY_CONFLICT", "Key idempotensi digunakan untuk payload lain.");
    return success(existingKey.response, { idempotent: true });
  }

  const classRow = await prisma.class.findFirst({
    where: {
      id: parsed.data.class_id,
      homeroomTeacherId: user.id,
      schoolId: user.schoolId,
      deletedAt: null,
      school: { isActive: true, deletedAt: null },
    },
    include: {
      school: { include: { sppg: true } },
      students: {
        where: { schoolId: user.schoolId, isActive: true, deletedAt: null },
        orderBy: { nisn: "asc" },
      },
    },
  });
  if (!classRow) return apiError(403, "FORBIDDEN", "Kelas berada di luar cakupan wali kelas.");
  if (classRow.students.length === 0) return apiError(422, "EMPTY_CLASS", "Kelas belum memiliki siswa aktif.");

  const attendanceDate = new Date(`${parsed.data.attendance_date}T00:00:00Z`);
  const existingBatch = await prisma.attendanceBatch.findUnique({
    where: { classId_attendanceDate: { classId: classRow.id, attendanceDate } },
  });
  if (existingBatch) {
    return apiError(409, "ATTENDANCE_BATCH_EXISTS", "Sudah ada batch presensi untuk kelas dan tanggal ini.");
  }

  let detection;
  try {
    detection = await detectFaces(image);
  } catch (error) {
    if (error instanceof CvServiceError) {
      return apiError(503, error.code, error.message);
    }
    return apiError(502, "CV_ERROR", "Terjadi kesalahan saat memproses gambar.");
  }

  const faceDetections = {
    image: detection.image,
    face_count: detection.face_count,
    faces: detection.faces,
  };
  const code = `BATCH-${classRow.code}-${parsed.data.attendance_date.replaceAll("-", "")}-${idempotencyKey.slice(0, 8)}`;
  const responseData = await prisma.$transaction(async (tx) => {
    const batch = await tx.attendanceBatch.create({
      data: {
        code,
        classId: classRow.id,
        schoolId: classRow.schoolId,
        attendanceDate,
        status: "NEEDS_REVIEW",
        totalFacesDetected: detection.face_count,
        totalMatched: 0,
        totalUnidentified: detection.face_count,
        modelName: detection.detector,
        modelVersion: detection.model_version,
        faceDetections,
        simulation: false,
        uploadedById: user.id,
        records: {
          create: classRow.students.map((student) => ({
            studentId: student.id,
            status: "PENDING_REVIEW",
            method: "SYSTEM",
          })),
        },
      },
    });

    const records = classRow.students.map((student) => ({
      student_id: student.id,
      nisn: student.nisn,
      full_name: student.fullName,
      eligibility: evaluateEligibility({
        isActive: student.isActive,
        desil: student.desil,
        schoolActive: classRow.school.isActive,
        sppgActive: classRow.school.sppg?.isActive ?? false,
      }),
      status: "PENDING_REVIEW",
      method: "SYSTEM",
      face_index: null,
      note: null,
    }));
    const response = {
      id: batch.id,
      code: batch.code,
      status: batch.status,
      attendance_date: parsed.data.attendance_date,
      class: { id: classRow.id, code: classRow.code, name: classRow.name },
      cv_mode: "real_detection",
      model_name: detection.detector,
      model_version: detection.model_version,
      simulation: false,
      total_faces_detected: detection.face_count,
      total_matched: 0,
      total_unidentified: detection.face_count,
      detections: faceDetections,
      records,
    };

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "ATTENDANCE_BATCH_CREATED",
        entityType: "AttendanceBatch",
        entityId: batch.id,
        after: {
          simulation: false,
          status: batch.status,
          total_faces_detected: detection.face_count,
          identity_matching: "manual_review_required",
        },
      },
    });
    await tx.idempotencyKey.create({
      data: {
        key: idempotencyKey,
        scope: "attendance_batch",
        payloadHash,
        statusCode: 200,
        response,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    return response;
  });

  return success(responseData);
}
