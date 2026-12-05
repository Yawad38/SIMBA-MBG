import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Maintenance: purge sessions and idempotency keys that have expired.
 *
 * Intended to run on a schedule (e.g. a cron or the deploy hook). A no-auth
 * endpoint is chosen for convenience; restrict network access if you expose it
 * beyond localhost.
 */
export async function GET(request: NextRequest) {
  const configuredToken = process.env.MAINTENANCE_TOKEN;
  const suppliedToken = request.headers.get("x-maintenance-token");
  if (!configuredToken || suppliedToken !== configuredToken) {
    return apiError(403, "FORBIDDEN", "Akses pemeliharaan ditolak.");
  }
  const now = new Date();
  const sessionCount = await prisma.session.count({ where: { expiresAt: { lt: now } } });
  await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });

  const keyCount = await prisma.idempotencyKey.count({ where: { expiresAt: { lt: now } } });
  await prisma.idempotencyKey.deleteMany({ where: { expiresAt: { lt: now } } });

  return success({
    pruned_sessions: sessionCount,
    pruned_idempotency_keys: keyCount,
    at: now.toISOString(),
  });
}
