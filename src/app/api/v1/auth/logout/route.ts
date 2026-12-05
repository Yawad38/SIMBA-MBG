import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { success, apiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getSessionUser, verifyCsrf } from "@/lib/auth";
import { NextRequest } from "next/server";

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");
  const cookieStore = await cookies();
  const token = cookieStore.get("simba_session")?.value;
  if (token) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await prisma.session.updateMany({ where: { tokenHash }, data: { revokedAt: new Date() } });
  }
  const response = success({ logged_out: true });
  response.cookies.set("simba_session", "", { expires: new Date(0), path: "/" });
  response.cookies.set("simba_csrf", "", { expires: new Date(0), path: "/" });
  return response;
}
