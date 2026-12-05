import { NextResponse } from "next/server";

export function success(data: unknown, meta: Record<string, unknown> = {}) {
  return NextResponse.json({
    data,
    meta: {
      request_id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...meta,
    },
  });
}

export function apiError(status: number, code: string, message: string, details?: unknown) {
  return NextResponse.json({
    error: {
      code,
      message,
      ...(details ? { details } : {}),
      request_id: crypto.randomUUID(),
    },
  }, { status });
}
