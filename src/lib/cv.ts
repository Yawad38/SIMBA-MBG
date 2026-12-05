export type CvFace = {
  face_index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
};

export type CvDetection = {
  detector: string;
  model_version: string;
  simulation: false;
  identity_matching: "not_performed";
  image: { width: number; height: number };
  face_count: number;
  faces: CvFace[];
};

export class CvServiceError extends Error {
  code: "CV_UNAVAILABLE" | "CV_BAD_RESPONSE";

  constructor(code: "CV_UNAVAILABLE" | "CV_BAD_RESPONSE", message: string) {
    super(message);
    this.name = "CvServiceError";
    this.code = code;
  }
}

function serviceUrl(): string {
  return (process.env.CV_SERVICE_URL ?? "http://localhost:8001").replace(/\/$/, "");
}

/**
 * Send an image to the Python OpenCV service and return real face detections.
 * Identity matching is intentionally NOT performed here.
 */
export async function detectFaces(file: File): Promise<CvDetection> {
  const form = new FormData();
  form.append("image", file, file.name || "upload.jpg");

  let response: Response;
  try {
    response = await fetch(`${serviceUrl()}/detect`, {
      method: "POST",
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new CvServiceError(
      "CV_UNAVAILABLE",
      `Layanan computer vision tidak dapat dihubungi${error instanceof Error ? `: ${error.message}` : "."}`,
    );
  }

  if (!response.ok) {
    throw new CvServiceError(
      response.status >= 500 ? "CV_UNAVAILABLE" : "CV_BAD_RESPONSE",
      `Layanan computer vision menolak gambar (HTTP ${response.status}).`,
    );
  }

  const payload = (await response.json().catch(() => null)) as CvDetection | null;
  if (!payload || typeof payload.face_count !== "number" || !Array.isArray(payload.faces)) {
    throw new CvServiceError("CV_BAD_RESPONSE", "Respons layanan computer vision tidak valid.");
  }
  return payload;
}
