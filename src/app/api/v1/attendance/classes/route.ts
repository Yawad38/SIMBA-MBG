import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["HOMEROOM_TEACHER"])) {
    return apiError(403, "FORBIDDEN", "Akses ditolak.");
  }

  const classes = await prisma.class.findMany({
    where: {
      homeroomTeacherId: user.id,
      schoolId: user.schoolId ?? "__no_school__",
      deletedAt: null,
      school: { isActive: true, deletedAt: null },
    },
    include: {
      _count: { select: { students: { where: { isActive: true, deletedAt: null } } } },
    },
    orderBy: { name: "asc" },
  });

  return success(classes.map((classRow) => ({
    id: classRow.id,
    code: classRow.code,
    name: classRow.name,
    student_count: classRow._count.students,
  })));
}
