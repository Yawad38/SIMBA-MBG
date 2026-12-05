import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";
import { CvServiceError, detectFaces } from "@/lib/cv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["HOMEROOM_TEACHER", "SCHOOL"])) {
    return apiError(403, "FORBIDDEN", "Akses ditolak.");
  }
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");

  const form = await request.formData().catch(() => null);
  if (!form) return apiError(400, "VALIDATION_ERROR", "Form data tidak valid.");
  const image = form.get("image");
  if (!(image instanceof File)) return apiError(400, "VALIDATION_ERROR", "Berkas gambar wajib diunggah.");
  if (!ALLOWED_TYPES.has(image.type)) {
    return apiError(415, "UNSUPPORTED_MEDIA_TYPE", "Gunakan gambar JPEG, PNG, atau WebP.");
  }
  if (image.size === 0) return apiError(400, "VALIDATION_ERROR", "Berkas gambar kosong.");
  if (image.size > MAX_BYTES) return apiError(413, "PAYLOAD_TOO_LARGE", "Ukuran gambar maksimal 10 MB.");

  let detection;
  try {
    detection = await detectFaces(image);
  } catch (error) {
    if (error instanceof CvServiceError) {
      return apiError(503, error.code, error.message);
    }
    return apiError(502, "CV_ERROR", "Terjadi kesalahan saat memproses gambar.");
  }

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "CV_FACE_DETECTION_RUN",
      entityType: "AttendanceBatch",
      entityId: "preview",
      after: {
        detector: detection.detector,
        model_version: detection.model_version,
        face_count: detection.face_count,
        identity_matching: detection.identity_matching,
      },
    },
  });

  // Detection is real. Student identity matching is still simulated in the demo.
  return success(detection);
}
