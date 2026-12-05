import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";

const statusSchema = z.object({
  status: z.enum(["SENT", "RECEIVED", "CANCELED"]),
  note: z.string().trim().min(1).max(200).optional(),
  receiver_name: z.string().trim().min(1).max(100).optional(),
});

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["SPPG"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");
  if (!user.sppgId) return apiError(403, "FORBIDDEN", "Tenant SPPG tidak ditemukan.");

  const body = await request.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) return apiError(422, "VALIDATION_ERROR", "Status pengiriman tidak valid.", parsed.error.flatten());

  const delivery = await prisma.delivery.findFirst({
    where: { id, school: { sppgId: user.sppgId, deletedAt: null } },
  });
  if (!delivery) return apiError(404, "NOT_FOUND", "Pengiriman tidak ditemukan.");
  if (delivery.status === "RECEIVED") return apiError(409, "DELIVERY_ALREADY_RECEIVED", "Pengiriman sudah diterima.");
  if (parsed.data.status === "RECEIVED" && !delivery.proofSha256) {
    return apiError(422, "PROOF_REQUIRED", "Bukti BAST wajib diunggah sebelum status diterima.");
  }
  if (delivery.status === "CANCELED") return apiError(409, "DELIVERY_CANCELED", "Pengiriman yang dibatalkan tidak dapat diproses.");

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.delivery.update({
      where: { id: delivery.id },
      data: {
        status: parsed.data.status,
        departedAt: parsed.data.status === "SENT" ? new Date() : delivery.departedAt,
        receivedAt: parsed.data.status === "RECEIVED" ? new Date() : delivery.receivedAt,
        receiverName: parsed.data.receiver_name ?? delivery.receiverName,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DELIVERY_STATUS_CHANGED",
        entityType: "Delivery",
        entityId: delivery.id,
        before: { status: delivery.status },
        after: { status: row.status, note: parsed.data.note ?? null },
      },
    });
    return row;
  });
  return success({
    id: updated.id,
    code: updated.code,
    status: updated.status,
    departed_at: updated.departedAt?.toISOString() ?? null,
    received_at: updated.receivedAt?.toISOString() ?? null,
  });
}
