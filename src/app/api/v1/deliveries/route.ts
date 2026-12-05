import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser, requireRole, verifyCsrf } from "@/lib/auth";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  school_id: z.string().uuid(),
  delivery_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  portions_sent: z.number().int().positive(),
  courier_name: z.string().trim().min(1).max(100).optional(),
  vehicle_plate: z.string().trim().min(1).max(30).optional(),
});

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["SPPG", "SCHOOL", "BGN"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");

  const date = request.nextUrl.searchParams.get("date");
  const status = request.nextUrl.searchParams.get("status");
  const where: Record<string, unknown> = {};
  if (date) where.attendanceDate = new Date(`${date}T00:00:00Z`);
  if (status) where.status = status;
  if (user.role === "SPPG") where.school = { sppgId: user.sppgId };
  if (user.role === "SCHOOL") where.schoolId = user.schoolId;

  const rows = await prisma.delivery.findMany({
    where,
    include: { school: { select: { id: true, code: true, name: true } } },
    orderBy: { attendanceDate: "desc" },
  });
  return success(rows.map((row) => ({
    id: row.id,
    code: row.code,
    status: row.status,
    school: row.school,
    attendance_date: row.attendanceDate.toISOString().slice(0, 10),
    portions_sent: row.portions,
    courier_name: row.courier,
    vehicle_plate: row.vehiclePlate,
    departed_at: row.departedAt?.toISOString() ?? null,
    received_at: row.receivedAt?.toISOString() ?? null,
    receiver_name: row.receiverName,
    proof_sha256: row.proofSha256,
  })));
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  if (!requireRole(user, ["SPPG"])) return apiError(403, "FORBIDDEN", "Akses ditolak.");
  if (!(await verifyCsrf(request))) return apiError(403, "CSRF_INVALID", "Token CSRF tidak valid.");
  if (!user.sppgId) return apiError(403, "FORBIDDEN", "Tenant SPPG tidak ditemukan.");

  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return apiError(422, "VALIDATION_ERROR", "Data pengiriman tidak valid.", parsed.error.flatten());

  const school = await prisma.school.findFirst({
    where: { id: parsed.data.school_id, sppgId: user.sppgId, isActive: true, deletedAt: null },
  });
  if (!school) return apiError(403, "FORBIDDEN", "Sekolah berada di luar cakupan SPPG.");

  const attendanceDate = new Date(`${parsed.data.delivery_date}T00:00:00Z`);
  const idempotencyKey = request.headers.get("idempotency-key");
  if (!idempotencyKey) return apiError(400, "VALIDATION_ERROR", "Header Idempotency-Key wajib diisi.");
  const payloadHash = JSON.stringify(parsed.data);
  const existing = await prisma.idempotencyKey.findUnique({
    where: { key_scope: { key: idempotencyKey, scope: "delivery_create" } },
  });
  if (existing) {
    if (existing.payloadHash !== payloadHash) return apiError(409, "IDEMPOTENCY_CONFLICT", "Key idempotensi digunakan untuk payload lain.");
    return success(existing.response, { idempotent: true });
  }

  const result = await prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.create({
      data: {
        code: `DLV-${school.code}-${parsed.data.delivery_date.replaceAll("-", "")}-${idempotencyKey.slice(0, 8).toUpperCase()}`,
        schoolId: school.id,
        attendanceDate,
        status: "DRAFT",
        portions: parsed.data.portions_sent,
        courier: parsed.data.courier_name ?? null,
        vehiclePlate: parsed.data.vehicle_plate ?? null,
      },
    });
    const response = {
      id: delivery.id,
      code: delivery.code,
      status: delivery.status,
      school: { id: school.id, code: school.code, name: school.name },
      portions_sent: delivery.portions,
      attendance_date: parsed.data.delivery_date,
    };
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "DELIVERY_CREATED",
        entityType: "Delivery",
        entityId: delivery.id,
        after: response,
      },
    });
    await tx.idempotencyKey.create({
      data: {
        key: idempotencyKey,
        scope: "delivery_create",
        payloadHash,
        statusCode: 201,
        response,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    return response;
  });
  return success(result, { status: "DRAFT" });
}
