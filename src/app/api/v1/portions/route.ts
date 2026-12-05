import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return apiError(401, "UNAUTHENTICATED", "Sesi tidak ditemukan.");
  const date = request.nextUrl.searchParams.get("attendance_date");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return apiError(400, "VALIDATION_ERROR", "attendance_date wajib YYYY-MM-DD.");
  const attendanceDate = new Date(`${date}T00:00:00Z`);

  if (user.role === "SCHOOL" || user.role === "HOMEROOM_TEACHER") {
    if (!user.schoolId) return apiError(403, "FORBIDDEN", "Tenant sekolah tidak ditemukan.");
    const rows = await prisma.dailyPortion.findMany({
      where: { schoolId: user.schoolId, attendanceDate },
      include: { school: { select: { id: true, code: true, name: true } } },
    });
    return success(rows.map((row) => ({
      school: row.school,
      attendance_date: date,
      target_portions: row.targetPortions,
      real_portions: row.realPortions,
      buffer_portions: row.bufferPortions,
      total_portions: row.totalPortions,
      calculation_source: row.calculationSource,
    })));
  }

  if (user.role === "SPPG") {
    if (!user.sppgId) return apiError(403, "FORBIDDEN", "Tenant SPPG tidak ditemukan.");
    const rows = await prisma.dailyPortion.findMany({
      where: { attendanceDate, school: { sppgId: user.sppgId } },
      include: { school: { select: { id: true, code: true, name: true } } },
      orderBy: { school: { code: "asc" } },
    });
    return success(rows.map((row) => ({
      school: row.school,
      attendance_date: date,
      target_portions: row.targetPortions,
      real_portions: row.realPortions,
      buffer_portions: row.bufferPortions,
      total_portions: row.totalPortions,
      calculation_source: row.calculationSource,
    })));
  }

  if (user.role === "BGN") {
    const rows = await prisma.dailyPortion.findMany({
      where: { attendanceDate },
      include: { school: { select: { id: true, code: true, name: true } } },
      orderBy: { school: { code: "asc" } },
    });
    return success(rows.map((row) => ({
      school: row.school,
      attendance_date: date,
      target_portions: row.targetPortions,
      real_portions: row.realPortions,
      buffer_portions: row.bufferPortions,
      total_portions: row.totalPortions,
      calculation_source: row.calculationSource,
    })));
  }

  if (user.role === "PUBLIC") {
    const rows = await prisma.dailyPortion.findMany({
      where: { attendanceDate },
    });
    const target = rows.reduce((sum, row) => sum + row.targetPortions, 0);
    const real = rows.reduce((sum, row) => sum + row.realPortions, 0);
    return success({
      attendance_date: date,
      school_count: rows.length,
      target_portions: target,
      real_portions: real,
      delivery_percentage: target ? Number(((real / target) * 100).toFixed(2)) : 0,
      calculation_source: "ATTENDANCE",
    });
  }

  return apiError(403, "FORBIDDEN", "Akses ditolak.");
}
