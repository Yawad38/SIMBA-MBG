import { cookies } from "next/headers";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "./prisma";

export type AuthUser = Prisma.UserGetPayload<{
  include: { school: true; sppg: true };
}>;

export async function getSessionUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("simba_session")?.value;
  if (!token) return null;

  const crypto = await import("node:crypto");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const session = await prisma.session.findFirst({
    where: { tokenHash, revokedAt: null, expiresAt: { gt: new Date() } },
    include: { user: { include: { school: true, sppg: true } } },
  });
  return session?.user.isActive ? session.user : null;
}

export function requireRole(user: AuthUser | null, roles: Role[]) {
  return Boolean(user && roles.includes(user.role));
}

export async function verifyCsrf(request: Request): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get("simba_session")?.value;
  const csrfToken = request.headers.get("x-csrf-token");
  if (!token || !csrfToken) return false;
  const crypto = await import("node:crypto");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const csrfHash = crypto.createHash("sha256").update(csrfToken).digest("hex");
  const session = await prisma.session.findFirst({
    where: { tokenHash, csrfHash, revokedAt: null, expiresAt: { gt: new Date() } },
  });
  return Boolean(session);
}
