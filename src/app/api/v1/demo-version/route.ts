import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { success, apiError } from "@/lib/api";
import { demoVersion } from "@/lib/demo-version";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/demo-version
 *
 * Returns the currently active demo configuration.
 * Public (no auth required) so any client can check which demo variant
 * the system is running as (APP_MODE, CV_MODE, version label).
 */
export async function GET(request: NextRequest) {
  try {
    // Public endpoint: no auth, no tenant scope.
    return success({
      app_mode: demoVersion.appMode,
      cv_mode: demoVersion.cvMode,
      version: demoVersion.version,
      is_demo: demoVersion.isDemo,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return apiError(500, "INTERNAL_ERROR", `Demo-version read failed: ${message}`);
  }
}
