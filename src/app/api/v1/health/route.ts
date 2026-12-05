import { prisma } from "@/lib/prisma";
import { success, apiError } from "@/lib/api";
import { demoVersion } from "@/lib/demo-version";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    let cv: "ready" | "unavailable" | "not_configured" = "not_configured";
    if (demoVersion.cvMode === "real") {
      const cvUrl = process.env.CV_SERVICE_URL;
      if (!cvUrl) {
        cv = "unavailable";
      } else {
        try {
          const response = await fetch(`${cvUrl.replace(/\/$/, "")}/health`, {
            signal: AbortSignal.timeout(1500),
            cache: "no-store",
          });
          cv = response.ok ? "ready" : "unavailable";
        } catch {
          cv = "unavailable";
        }
      }
    }
    let queue: "ready" | "unavailable" | "not_configured" = "not_configured";
    if (process.env.REDIS_URL) {
      try {
        const redisUrl = new URL(process.env.REDIS_URL);
        const net = await import("node:net");
        queue = await new Promise<"ready" | "unavailable">((resolve) => {
          const socket = net.createConnection({
            host: redisUrl.hostname,
            port: Number(redisUrl.port || 6379),
            timeout: 1500,
          });
          socket.once("connect", () => {
            socket.end();
            resolve("ready");
          });
          socket.once("timeout", () => {
            socket.destroy();
            resolve("unavailable");
          });
          socket.once("error", () => resolve("unavailable"));
        });
      } catch {
        queue = "unavailable";
      }
    }
    let storage: "ready" | "unavailable" | "not_configured" = "not_configured";
    const minioUrl = process.env.MINIO_HEALTH_URL;
    if (minioUrl) {
      try {
        const response = await fetch(minioUrl, { signal: AbortSignal.timeout(1500), cache: "no-store" });
        storage = response.ok ? "ready" : "unavailable";
      } catch {
        storage = "unavailable";
      }
    }
    const payload = {
      web: "ready",
      database: "ready",
      queue,
      storage,
      cv_mode: demoVersion.cvMode,
      cv,
      demo: {
        mode: demoVersion.appMode,
        version: demoVersion.version,
        is_demo: demoVersion.isDemo,
      },
    };
    const requiredUnavailable =
      (demoVersion.appMode === "production" &&
        (storage === "not_configured" || (demoVersion.cvMode === "real" && cv !== "ready"))) ||
      queue === "unavailable" ||
      storage === "unavailable";
    if (requiredUnavailable) {
      return apiError(503, "DEPENDENCY_UNAVAILABLE", "Satu atau lebih dependensi belum siap.", payload);
    }
    return success(payload);
  } catch {
    return apiError(503, "DEPENDENCY_UNAVAILABLE", "Database belum siap.");
  }
}
