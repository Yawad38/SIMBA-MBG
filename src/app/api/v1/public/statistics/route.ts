import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const latest = await prisma.dailyPortion.findFirst({
    where: { lockedAt: { not: null } },
    orderBy: { attendanceDate: "desc" },
    select: { attendanceDate: true },
  });
  const date = request.nextUrl.searchParams.get("attendance_date")
    ?? latest?.attendanceDate.toISOString().slice(0, 10);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return apiError(400, "VALIDATION_ERROR", "attendance_date wajib YYYY-MM-DD.");
  }
  const attendanceDate = new Date(`${date}T00:00:00Z`);
  const portions = await prisma.dailyPortion.findMany({
    where: { attendanceDate },
  });
  const target = portions.reduce((sum, row) => sum + row.targetPortions, 0);
  const real = portions.reduce((sum, row) => sum + row.realPortions, 0);
  return success({
    attendance_date: date,
    school_count: portions.length,
    target_portions: target,
    real_portions: real,
    delivery_percentage: target ? Number(((real / target) * 100).toFixed(2)) : 0,
    cv_mode: "simulated",
  }, { public: true });
}
