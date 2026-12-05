import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";

const statusSchema = z.object({
  is_active: z.boolean(),
  reason: z.string().trim().min(1).max(200),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const actor = await getSessionUser();
  if (!actor) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(actor, ["BGN"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");

  const body = await request.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) return apiError(422, "VALIDATION_ERROR", "Perubahan akun tidak valid.", parsed.error.flatten());
  if (actor.id === id) return apiError(409, "SELF_ACCOUNT_CHANGE", "Akun aktor tidak boleh dinonaktifkan sendiri.");

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user || user.deletedAt) return apiError(404, "NOT_FOUND", "Akun tidak ditemukan.");

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.user.update({
      where: { id: user.id },
      data: { isActive: parsed.data.is_active },
    });
    if (!parsed.data.is_active) {
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: parsed.data.is_active ? "ACCOUNT_ACTIVATED" : "ACCOUNT_DEACTIVATED",
        entityType: "User",
        entityId: user.id,
        before: { is_active: user.isActive },
        after: { is_active: row.isActive, reason: parsed.data.reason },
      },
    });
    return row;
  });
  return success({
    id: updated.id,
    is_active: updated.isActive,
  });
}
