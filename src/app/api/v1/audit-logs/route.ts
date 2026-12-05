import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["BGN"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");

  const entityType = request.nextUrl.searchParams.get("entity_type");
  const entityId = request.nextUrl.searchParams.get("entity_id");
  const take = Math.min(200, Math.max(1, Number(request.nextUrl.searchParams.get("take") ?? 50)));
  const logs = await prisma.auditLog.findMany({
    where: {
      ...(entityType ? { entityType } : {}),
      ...(entityId ? { entityId } : {}),
    },
    include: { actor: { select: { id: true, identifier: true, fullName: true, role: true } } },
    orderBy: { createdAt: "desc" },
    take,
  });
  return success(logs.map((log) => ({
    id: log.id,
    actor: log.actor,
    action: log.action,
    entity_type: log.entityType,
    entity_id: log.entityId,
    before: log.before,
    after: log.after,
    request_id: log.requestId,
    created_at: log.createdAt.toISOString(),
  })), { count: logs.length });
}
