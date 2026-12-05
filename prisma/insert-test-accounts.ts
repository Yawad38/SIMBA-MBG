/**
 * InsertTestAccounts.ts
 *
 * One-off script to insert demo test accounts with KNOWN passwords
 * so you can log in and test each role's pages.
 *
 * Usage:
 *   npx tsx --env-file=.env prisma/insert-test-accounts.ts
 *
 * This does NOT replace prisma/seed.ts — it adds extra accounts on top
 * of whatever is already in the database. Run prisma/seed.ts first so the
 * school (SKL-BKT-001) and SPPG (SPPG-BKT-01) referenced here exist.
 */

import { Prisma, PrismaClient, Role } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

const SCHOOL_CODE = "SKL-BKT-001";
const SPPG_CODE = "SPPG-BKT-01";
const TEST_PASSWORD = "TestPass123!";

type TestAccount = {
  identifier: string;
  role: Role;
  fullName: string;
  email: string;
  password: string;
  schoolCode?: string;
  sppgCode?: string;
};

// Test accounts: identifier, role, fullName, email, tenant scope
const TEST_ACCOUNTS: TestAccount[] = [
  // School role — switch to /sekolah/* pages
  {
    identifier: "TEST-SCHOOL-001",
    role: "SCHOOL" as const,
    fullName: "Udin Sekolah (Sintetis)",
    email: "test.school@synth.local",
    password: TEST_PASSWORD,
    schoolCode: SCHOOL_CODE,
  },
  // Homeroom Teacher role — switch to /wali/* pages
  {
    identifier: "TEST-WALI-001",
    role: "HOMEROOM_TEACHER" as const,
    fullName: "Bu Guru Kelas (Sintetis)",
    email: "test.wali@synth.local",
    password: TEST_PASSWORD,
    schoolCode: SCHOOL_CODE,
  },
  // SPPG role — switch to /sppg/* pages
  {
    identifier: "TEST-SPPG-001",
    role: "SPPG" as const,
    fullName: "Bapak Admin SPPG (Sintetis)",
    email: "test.sppg@synth.local",
    password: TEST_PASSWORD,
    sppgCode: SPPG_CODE,
  },
  // BGN role — switch to /bgn/* pages
  {
    identifier: "TEST-BGN-001",
    role: "BGN" as const,
    fullName: "Ibu Inspeksi BGN (Sintetis)",
    email: "test.bgn@synth.local",
    password: TEST_PASSWORD,
  },
  // PUBLIC role — no tenant scope, test public pages
  {
    identifier: "TEST-PUBLIC-001",
    role: "PUBLIC" as const,
    fullName: "Pak Kunjungan (Sintetis)",
    email: "test.public@synth.local",
    password: TEST_PASSWORD,
  },
];

async function main() {
  // Resolve tenant IDs by code instead of hard-coding UUIDs. Seed creates
  // these rows with generated UUIDs, so hard-coded IDs break on a fresh DB.
  const school = await prisma.school.findUnique({ where: { code: SCHOOL_CODE }, select: { id: true } });
  if (!school) {
    throw new Error(`School ${SCHOOL_CODE} not found. Run "npm run db:seed" first.`);
  }
  const sppg = await prisma.sppg.findUnique({ where: { code: SPPG_CODE }, select: { id: true } });
  if (!sppg) {
    throw new Error(`SPPG ${SPPG_CODE} not found. Run "npm run db:seed" first.`);
  }

  let inserted = 0;
  let updated = 0;

  for (const account of TEST_ACCOUNTS) {
    // Hash each account's own password so the printed credentials are the
    // real ones (the old script printed TestPass123! but hashed SEED_PASSWORD).
    const passwordHash = await argon2.hash(account.password, { type: argon2.argon2id });

    // Build the upsert data
    const data: Prisma.UserUncheckedCreateInput = {
      identifier: account.identifier,
      fullName: account.fullName,
      email: account.email,
      passwordHash,
      role: account.role,
      isActive: true,
    };

    if (account.schoolCode) data.schoolId = school.id;
    if (account.sppgCode) data.sppgId = sppg.id;

    const existing = await prisma.user.findUnique({
      where: { identifier: account.identifier },
    });

    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data,
      });
      updated++;
      console.log(`  Updated: ${account.identifier} (role: ${account.role})`);
    } else {
      await prisma.user.create({
        data,
      });
      inserted++;
      console.log(`  Inserted: ${account.identifier} (role: ${account.role})`);
    }
  }

  console.log(`\nDone: ${inserted} inserted, ${updated} updated.`);
  console.log(`\nLog in with any of these at http://localhost:3000/masuk:`);
  for (const account of TEST_ACCOUNTS) {
    console.log(`  ${account.role.padEnd(18)} ${account.identifier.padEnd(18)} password: ${account.password}`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
