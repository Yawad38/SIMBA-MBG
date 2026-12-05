import { success, apiError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  return success({
    id: user.id,
    full_name: user.fullName,
    role: user.role,
    school: user.school ? { id: user.school.id, code: user.school.code, name: user.school.name } : null,
    sppg: user.sppg ? { id: user.sppg.id, code: user.sppg.code, name: user.sppg.name } : null,
  });
}
