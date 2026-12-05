import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["SPPG", "SCHOOL"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");

  if (user.role === "SPPG" && !user.sppgId) return apiError(403, "FORBIDDEN", "Tenant SPPG tidak ditemukan.");
  if (user.role === "SCHOOL" && !user.schoolId) return apiError(403, "FORBIDDEN", "Tenant sekolah tidak ditemukan.");
  const delivery = await prisma.delivery.findFirst({
    where: user.role === "SPPG"
      ? { id, school: { sppgId: user.sppgId! } }
      : { id, schoolId: user.schoolId! },
  });
  if (!delivery) return apiError(404, "NOT_FOUND", "Pengiriman tidak ditemukan.");
  if (delivery.status === "RECEIVED") return apiError(409, "DELIVERY_ALREADY_RECEIVED", "Pengiriman sudah diterima.");

  const form = await request.formData().catch(() => null);
  const file = form?.get("proof");
  if (!(file instanceof File)) return apiError(400, "VALIDATION_ERROR", "Berkas bukti wajib diunggah.");
  if (!ALLOWED_TYPES.has(file.type)) return apiError(415, "UNSUPPORTED_MEDIA_TYPE", "Gunakan JPEG, PNG, WebP, atau PDF.");
  if (file.size === 0) return apiError(400, "VALIDATION_ERROR", "Berkas bukti kosong.");
  if (file.size > MAX_BYTES) return apiError(413, "PAYLOAD_TOO_LARGE", "Ukuran bukti maksimal 10 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const proofSha256 = createHash("sha256").update(bytes).digest("hex");
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.delivery.update({
      where: { id: delivery.id },
      data: { proofSha256 },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DELIVERY_PROOF_UPLOADED",
        entityType: "Delivery",
        entityId: delivery.id,
        after: { proof_sha256: proofSha256, mime_type: file.type, size_bytes: file.size },
      },
    });
    return row;
  });
  return success({ id: updated.id, proof_sha256: updated.proofSha256 });
}
