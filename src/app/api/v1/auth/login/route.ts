import argon2 from "argon2";
import { randomBytes, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, success } from "@/lib/api";

export const runtime = "nodejs";

type FailedAttempt = { count: number; resetAt: number };
const failedAttempts = new Map<string, FailedAttempt>();

function loginAttemptKey(request: NextRequest, loginName: string) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return `${forwarded ?? "unknown"}:${loginName.toLowerCase()}`;
}

function isLoginRateLimited(key: string) {
  const now = Date.now();
  const attempt = failedAttempts.get(key);
  if (!attempt || attempt.resetAt <= now) {
    failedAttempts.delete(key);
    return false;
  }
  return attempt.count >= 5;
}

function recordFailedLogin(key: string) {
  const now = Date.now();
  const attempt = failedAttempts.get(key);
  if (!attempt || attempt.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    attempt.count += 1;
  }
}

const loginSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  identifier: z.string().trim().min(1).max(100).optional(),
  password: z.string().min(12).max(200),
}).refine((value) => Boolean(value.name || value.identifier), {
  path: ["name"],
  message: "Nama pengguna wajib diisi.",
});

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return apiError(400, "VALIDATION_ERROR", "Data yang dikirim tidak valid.", parsed.error.flatten());
  const loginName = parsed.data.name ?? parsed.data.identifier;
  if (!loginName) return apiError(400, "VALIDATION_ERROR", "Nama pengguna wajib diisi.");
  const attemptKey = loginAttemptKey(request, loginName);
  if (isLoginRateLimited(attemptKey)) {
    return apiError(429, "LOGIN_RATE_LIMITED", "Terlalu banyak percobaan login. Coba lagi setelah 15 menit.");
  }

  const candidates = await prisma.user.findMany({
    where: {
      OR: [
        { identifier: { equals: loginName, mode: "insensitive" } },
        { email: { equals: loginName, mode: "insensitive" } },
        { fullName: { equals: loginName, mode: "insensitive" } },
      ],
      deletedAt: null,
    },
    take: 10,
  });
  if (!candidates.length) {
    recordFailedLogin(attemptKey);
    return apiError(401, "INVALID_CREDENTIALS", "Nama pengguna atau kata sandi tidak valid.");
  }
  const validCandidates = await Promise.all(candidates.map(async (candidate) => (
    await argon2.verify(candidate.passwordHash, parsed.data.password).catch(() => false) ? candidate : null
  )));
  const matchingUsers = validCandidates.filter((candidate) => candidate !== null);
  if (matchingUsers.length !== 1) {
    recordFailedLogin(attemptKey);
    return apiError(401, "INVALID_CREDENTIALS", "Nama pengguna atau kata sandi tidak valid.");
  }
  const user = matchingUsers[0];
  if (!user.isActive) return apiError(403, "ACCOUNT_INACTIVE", "Akun tidak aktif.");

  const token = randomBytes(32).toString("hex");
  const csrfToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const csrfHash = createHash("sha256").update(csrfToken).digest("hex");
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
  await prisma.session.create({ data: { userId: user.id, tokenHash, csrfHash, expiresAt } });

  const tenant = user.role === "SCHOOL" || user.role === "HOMEROOM_TEACHER"
    ? await prisma.school.findUnique({ where: { id: user.schoolId ?? undefined }, select: { id: true, code: true, name: true } })
    : user.role === "SPPG"
      ? await prisma.sppg.findUnique({ where: { id: user.sppgId ?? undefined }, select: { id: true, code: true, name: true } })
      : null;

  const response = success({
    user: {
      id: user.id,
      full_name: user.fullName,
      role: user.role,
      school: tenant && user.role !== "SPPG" ? tenant : null,
      sppg: tenant && user.role === "SPPG" ? tenant : null,
    },
    csrf_token: csrfToken,
  });
  response.cookies.set("simba_session", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
  // Double-submit CSRF token (non-HttpOnly, readable by JS so the client can echo it back
  // as the x-csrf-token header); the session cookie itself stays HttpOnly.
  response.cookies.set("simba_csrf", csrfToken, {
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
  return response;
}
