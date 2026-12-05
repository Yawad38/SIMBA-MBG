import { PrismaClient, Role } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  if (process.env.APP_MODE === "production" || process.env.NODE_ENV === "production") {
    throw new Error("Seed demo ditolak pada lingkungan produksi.");
  }
  const password = process.env.SEED_PASSWORD;
  if (!password) throw new Error("SEED_PASSWORD wajib diisi untuk seed demo.");
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  const region = await prisma.region.upsert({
    where: { code: "RG-1375" },
    update: { name: "Kota Bukittinggi" },
    create: { code: "RG-1375", name: "Kota Bukittinggi", level: "city" },
  });
  const sppg = await prisma.sppg.upsert({
    where: { code: "SPPG-BKT-01" },
    update: { name: "SPPG Bukittinggi", regionId: region.id },
    create: { code: "SPPG-BKT-01", name: "SPPG Bukittinggi", regionId: region.id, phone: "0752-000001" },
  });

  const schoolData = [
    ["SKL-BKT-001", "NPSN000001", "SMPN 1 Bukittinggi", 240, 222],
    ["SKL-BKT-002", "NPSN000002", "SDN 01 Bukittinggi", 180, 164],
    ["SKL-BKT-003", "NPSN000003", "SDN 03 Pakan Kurai", 170, 152],
    ["SKL-BKT-004", "NPSN000004", "SDN 04 Tarok Dipo", 160, 145],
    ["SKL-BKT-005", "NPSN000005", "SMPN 2 Bukittinggi", 190, 176],
    ["SKL-BKT-006", "NPSN000006", "SDN 05 Campago", 170, 154],
    ["SKL-BKT-007", "NPSN000007", "SDN 07 Kubu Gulai Bancah", 150, 136],
    ["SKL-BKT-008", "NPSN000008", "SDN 08 Kayu Kubu", 160, 135],
  ] as const;

  const schools = [];
  for (const [code, npsn, name, quota] of schoolData) {
    schools.push(await prisma.school.upsert({
      where: { code },
      update: { name, npsn, quota, regionId: region.id, sppgId: sppg.id },
      create: { code, npsn, name, quota, regionId: region.id, sppgId: sppg.id },
    }));
  }

  const smpn1 = schools[0];
  const year = await prisma.academicYear.upsert({
    where: { id: "00000000-0000-4000-8000-000000000001" },
    update: { name: "2026/2027", semester: "GANJIL", isActive: true },
    create: { id: "00000000-0000-4000-8000-000000000001", name: "2026/2027", semester: "GANJIL", startDate: new Date("2026-07-13T00:00:00Z"), endDate: new Date("2027-06-30T00:00:00Z"), isActive: true },
  });

  const teacher = await prisma.user.upsert({
    where: { identifier: "WALI-7A-001" },
    update: { fullName: "Ibu Rahmawati (Sintetis)", email: "wali7a@synth.local", passwordHash, role: "HOMEROOM_TEACHER", schoolId: smpn1.id, isActive: true },
    create: { identifier: "WALI-7A-001", email: "wali7a@synth.local", fullName: "Ibu Rahmawati (Sintetis)", passwordHash, role: "HOMEROOM_TEACHER", schoolId: smpn1.id, isActive: true },
  });
  await prisma.user.upsert({
    where: { identifier: "SCH-BKT-001" },
    update: { fullName: "Sekolah SMPN 1 (Sintetis)", email: "school@synth.local", passwordHash, role: "SCHOOL", schoolId: smpn1.id, isActive: true },
    create: { identifier: "SCH-BKT-001", email: "school@synth.local", fullName: "Sekolah SMPN 1 (Sintetis)", passwordHash, role: "SCHOOL", schoolId: smpn1.id, isActive: true },
  });
  await prisma.user.upsert({
    where: { identifier: "SPPG-BKT-01" },
    update: { fullName: "SPPG Bukittinggi (Sintetis)", email: "sppg@synth.local", passwordHash, role: "SPPG", sppgId: sppg.id, isActive: true },
    create: { identifier: "SPPG-BKT-01", email: "sppg@synth.local", fullName: "SPPG Bukittinggi (Sintetis)", passwordHash, role: "SPPG", sppgId: sppg.id, isActive: true },
  });
  await prisma.user.upsert({
    where: { identifier: "BGN-DEMO" },
    update: { fullName: "Pemerintah BGN (Sintetis)", email: "bgn@synth.local", passwordHash, role: "BGN", isActive: true },
    create: { identifier: "BGN-DEMO", email: "bgn@synth.local", fullName: "Pemerintah BGN (Sintetis)", passwordHash, role: "BGN", isActive: true },
  });

  const class7a = await prisma.class.upsert({
    where: { code: "CLS-BKT-001-7A-2026" },
    update: { name: "7A", gradeLevel: 7, schoolId: smpn1.id, academicYearId: year.id, homeroomTeacherId: teacher.id },
    create: { code: "CLS-BKT-001-7A-2026", name: "7A", gradeLevel: 7, schoolId: smpn1.id, academicYearId: year.id, homeroomTeacherId: teacher.id },
  });

  const studentIds: string[] = [];
  for (let i = 1; i <= 32; i++) {
    const nisn = `90000000${String(i).padStart(2, "0")}`;
    const student = await prisma.student.upsert({
      where: { nisn },
      update: { fullName: `Siswa Sintetis ${String(i).padStart(2, "0")}`, schoolId: smpn1.id, classId: class7a.id, desil: i <= 12 ? (i % 4) + 1 : 5, eligibilityStatus: i <= 12 ? "ELIGIBLE" : "INELIGIBLE" },
      create: { nisn, fullName: `Siswa Sintetis ${String(i).padStart(2, "0")}`, schoolId: smpn1.id, classId: class7a.id, desil: i <= 12 ? (i % 4) + 1 : 5, eligibilityStatus: i <= 12 ? "ELIGIBLE" : "INELIGIBLE" },
    });
    studentIds.push(student.id);
  }

  const attendanceDate = new Date("2026-11-24T00:00:00Z");
  const batch = await prisma.attendanceBatch.upsert({
    where: { code: "BATCH-BKT-001-7A-20261124-01" },
    update: { status: "VERIFIED", totalFacesDetected: 32, totalMatched: 28, totalUnidentified: 4, modelName: "simulated", modelVersion: "fixture-v1", simulation: true, uploadedById: teacher.id, reviewedById: teacher.id },
    create: { code: "BATCH-BKT-001-7A-20261124-01", classId: class7a.id, schoolId: smpn1.id, attendanceDate, status: "VERIFIED", totalFacesDetected: 32, totalMatched: 28, totalUnidentified: 4, modelName: "simulated", modelVersion: "fixture-v1", simulation: true, uploadedById: teacher.id, reviewedById: teacher.id },
  });

  for (let i = 0; i < studentIds.length; i++) {
    let status: "PRESENT" | "SICK" | "EXCUSED" | "ABSENT";
    let method: "SIMULATED" | "MANUAL";
    let note: string | null = null;
    if (i < 29) {
      status = "PRESENT";
      method = i < 28 ? "SIMULATED" : "MANUAL";
    } else if (i === 29) {
      status = "EXCUSED";
      method = "MANUAL";
      note = "Izin keluarga (data sintetis)";
    } else if (i === 30) {
      status = "SICK";
      method = "MANUAL";
      note = "Sakit (data sintetis)";
    } else {
      status = "ABSENT";
      method = "MANUAL";
      note = "Alpa (data sintetis)";
    }
    await prisma.attendanceRecord.upsert({
      where: { batchId_studentId: { batchId: batch.id, studentId: studentIds[i] } },
      update: { status, method, note, faceIndex: i + 1, similarity: method === "SIMULATED" ? 0.9900 : null, margin: method === "SIMULATED" ? 0.0800 : null, verifiedById: method === "MANUAL" ? teacher.id : null, verifiedAt: method === "MANUAL" ? new Date("2026-11-24T01:05:00Z") : null },
      create: { batchId: batch.id, studentId: studentIds[i], status, method, note, faceIndex: i + 1, similarity: method === "SIMULATED" ? 0.9900 : null, margin: method === "SIMULATED" ? 0.0800 : null, verifiedById: method === "MANUAL" ? teacher.id : null, verifiedAt: method === "MANUAL" ? new Date("2026-11-24T01:05:00Z") : null },
    });
  }

  for (let i = 0; i < schools.length; i++) {
    const [, , , target, real] = schoolData[i];
    await prisma.dailyPortion.upsert({
      where: { schoolId_attendanceDate: { schoolId: schools[i].id, attendanceDate } },
      update: { targetPortions: target, realPortions: real, bufferPortions: 0, bufferRate: 0, totalPortions: real, calculationSource: "ATTENDANCE", lockedAt: new Date("2026-11-24T01:30:00Z") },
      create: { schoolId: schools[i].id, attendanceDate, targetPortions: target, realPortions: real, bufferPortions: 0, bufferRate: 0, totalPortions: real, calculationSource: "ATTENDANCE", lockedAt: new Date("2026-11-24T01:30:00Z") },
    });
  }

  await prisma.delivery.upsert({
    where: { code: "DLV-BKT-20261124-001" },
    update: { schoolId: smpn1.id, attendanceDate, status: "RECEIVED", portions: 222, courier: "Kurir Sintetis", vehiclePlate: "BA 0000 SX", departedAt: new Date("2026-11-24T02:45:00Z"), receivedAt: new Date("2026-11-24T03:18:00Z"), receiverName: "Penerima Sintetis", proofSha256: "demo-synthetic-proof-sha256" },
    create: { code: "DLV-BKT-20261124-001", schoolId: smpn1.id, attendanceDate, status: "RECEIVED", portions: 222, courier: "Kurir Sintetis", vehiclePlate: "BA 0000 SX", departedAt: new Date("2026-11-24T02:45:00Z"), receivedAt: new Date("2026-11-24T03:18:00Z"), receiverName: "Penerima Sintetis", proofSha256: "demo-synthetic-proof-sha256" },
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
