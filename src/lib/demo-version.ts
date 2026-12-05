/**
 * Demo Version Configuration
 *
 * Manages "separate version of the demo" — the knobs that let the same app
 * run different demo environments without code changes:
 *
 * - APP_MODE:      "demo" (local prototype) vs "production" (locked-down)
 * - CV_MODE:       "simulated" (identity matching is a fixture) vs "real"
 *                  (future InsightFace identity recognition). Face DETECTION
 *                  is real and served by the Python OpenCV service regardless.
 * - VERSION:       Demo version identifier, e.g. "2026-11-24" or "v2.0-beta"
 *
 * This module centralizes the version/config resolution so the app can:
 *  1. Report which version is currently running (health, stats, API header).
 *  2. Branch behaviour on config (e.g. CV admission control, rate limits).
 *  3. Support a second demo "version" without deploying a new build.
 *
 * Usage:
 *   import { getDemoVersion } from "@/lib/demo-version";
 *   const v = getDemoVersion(); // { appMode, cvMode, version, isDemo }
 */

export type DemoAppMode = "demo" | "production";
export type DemoCvMode = "simulated" | "real";
export type DemoVersion = {
  /** App mode: prototype (demo) or locked-down (production) */
  appMode: DemoAppMode;
  /** Identity-matching mode: simulated fixture or real CV recognition */
  cvMode: DemoCvMode;
  /** Human-readable version label */
  version: string;
  /** True when running as a prototype (not production) */
  isDemo: boolean;
};

/** Defaults used when env vars are missing or invalid. */
const DEFAULTS: DemoVersion = {
  appMode: "demo",
  cvMode: "simulated",
  version: "2026-11-24",
  isDemo: true,
};

/**
 * Resolve demo version from environment variables.
 * Reads (in order of precedence):
 *   - APP_MODE
 *   - CV_MODE
 *   - VERSION
 * Falls back to safe defaults for local development.
 */
export function resolveDemoVersion(): DemoVersion {
  const appModeRaw = process.env.APP_MODE;
  const cvModeRaw = process.env.CV_MODE;
  const versionRaw = process.env.VERSION ?? "2026-11-24";

  let appMode: DemoAppMode = DEFAULTS.appMode;
  if (appModeRaw === "production" || appModeRaw === "demo") {
    appMode = appModeRaw;
  }

  let cvMode: DemoCvMode = DEFAULTS.cvMode;
  if (cvModeRaw === "real" || cvModeRaw === "simulated") {
    cvMode = cvModeRaw;
  }

  const isDemo = appMode === "demo";

  return {
    appMode,
    cvMode,
    version: versionRaw,
    isDemo,
  };
}

/** Singleton resolved at module load. */
export const demoVersion = resolveDemoVersion();

/** Convenience: is this app currently running in demo mode? */
export function isDemoMode(): boolean {
  return demoVersion.isDemo;
}

/** Convenience: is identity matching in simulated (fixture) mode? */
export function isCvSimulated(): boolean {
  return demoVersion.cvMode === "simulated";
}
