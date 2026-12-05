import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  nisn: z.string().trim().regex(/^\d{10,20}$/),
  full_name: z.string().trim().min(1).max(150),
  class_id: z.string().uuid(),
  desil: z.number().int().min(1).max(5),
});

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["SCHOOL", "HOMEROOM_TEACHER", "BGN"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");

  const search = request.nextUrl.searchParams.get("search")?.trim();
  const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") ?? 1));
  const take = Math.min(200, Math.max(1, Number(request.nextUrl.searchParams.get("take") ?? 50)));
  const where: Record<string, unknown> = { deletedAt: null, isActive: true };
  if (user.role === "SCHOOL") where.schoolId = user.schoolId;
  if (user.role === "HOMEROOM_TEACHER") {
    where.class = { homeroomTeacherId: user.id, schoolId: user.schoolId };
  }
  if (search) {
    where.OR = [
      { fullName: { contains: search, mode: "insensitive" } },
      { nisn: { contains: search } },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.student.findMany({
      where,
      include: { class: { select: { id: true, code: true, name: true } } },
      orderBy: [{ fullName: "asc" }, { nisn: "asc" }],
      skip: (page - 1) * take,
      take,
    }),
    prisma.student.count({ where }),
  ]);
  return success(rows.map((row) => ({
    id: row.id,
    nisn: row.nisn,
    full_name: row.fullName,
    class: row.class,
    desil: row.desil,
    eligibility_status: row.eligibilityStatus,
    is_active: row.isActive,
  })), { total, page, take, count: rows.length });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["SCHOOL"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");
  if (!user.schoolId) return apiError(403, "FORBIDDEN", "Tenant sekolah tidak ditemukan.");

  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return apiError(422, "VALIDATION_ERROR", "Data siswa tidak valid.", parsed.error.flatten());

  const duplicate = await prisma.student.findUnique({ where: { nisn: parsed.data.nisn } });
  if (duplicate) return apiError(409, "DUPLICATE_NISN", "NISN sudah terdaftar.");
  const classRow = await prisma.class.findFirst({
    where: { id: parsed.data.class_id, schoolId: user.schoolId, deletedAt: null },
  });
  if (!classRow) return apiError(403, "FORBIDDEN", "Kelas berada di luar cakupan sekolah.");

  const student = await prisma.$transaction(async (tx) => {
    const row = await tx.student.create({
      data: {
        nisn: parsed.data.nisn,
        fullName: parsed.data.full_name,
        schoolId: user.schoolId!,
        classId: classRow.id,
        desil: parsed.data.desil,
        eligibilityStatus: "INELIGIBLE",
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "STUDENT_CREATED",
        entityType: "Student",
        entityId: row.id,
        after: { nisn: row.nisn, full_name: row.fullName, class_id: row.classId, desil: row.desil },
      },
    });
    return row;
  });
  return success({
    id: student.id,
    nisn: student.nisn,
    full_name: student.fullName,
    class_id: student.classId,
    desil: student.desil,
  }, { status: "CREATED" });
}
