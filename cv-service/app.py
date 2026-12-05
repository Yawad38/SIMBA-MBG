"""
SIMBA MBG — OpenCV face detection service.

This service does REAL face detection on an uploaded image using OpenCV's
pretrained YuNet detector. It does NOT identify students and it does NOT use
training data. Identity matching in the SIMBA MBG demo stays simulated.

Run locally:
    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt
    .venv/bin/uvicorn app:app --host 0.0.0.0 --port 8001

Test:
    .venv/bin/pip install -r requirements-dev.txt
    .venv/bin/pytest -q
"""

from __future__ import annotations

import os
import threading
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_MODEL = BASE_DIR / "models" / "face_detection_yunet_2023mar.onnx"
MODEL_PATH = Path(os.getenv("FACE_MODEL_PATH", DEFAULT_MODEL))
MAX_IMAGE_BYTES = int(os.getenv("MAX_IMAGE_BYTES", str(10 * 1024 * 1024)))
MAX_IMAGE_WIDTH = int(os.getenv("MAX_IMAGE_WIDTH", "2000"))
SCORE_THRESHOLD = float(os.getenv("FACE_SCORE_THRESHOLD", "0.8"))
NMS_THRESHOLD = float(os.getenv("FACE_NMS_THRESHOLD", "0.3"))
TOP_K = int(os.getenv("FACE_TOP_K", "5000"))
MODEL_VERSION = "opencv-yunet-2023mar"
DETECTOR_NAME = "opencv-yunet"

detector: cv2.FaceDetectorYN | None = None
detector_lock = threading.Lock()


def load_detector() -> None:
    global detector
    if not MODEL_PATH.exists():
        raise RuntimeError(f"Face model not found: {MODEL_PATH}")
    detector = cv2.FaceDetectorYN.create(
        str(MODEL_PATH),
        "",
        (320, 320),
        SCORE_THRESHOLD,
        NMS_THRESHOLD,
        TOP_K,
    )
    if detector is None:
        raise RuntimeError(f"Failed to load face model: {MODEL_PATH}")


@asynccontextmanager
async def lifespan(_: FastAPI):
    load_detector()
    yield


app = FastAPI(
    title="SIMBA MBG CV Service",
    version="0.1.0",
    description="Real face detection (OpenCV YuNet). Identity matching is not performed.",
    lifespan=lifespan,
)

origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok" if detector is not None else "error",
        "detector": DETECTOR_NAME,
        "model_version": MODEL_VERSION,
        "mode": "real_detection",
        "identity_matching": "not_performed",
    }


def _decode_image(raw: bytes) -> np.ndarray:
    if not raw:
        raise HTTPException(status_code=400, detail="Berkas gambar kosong.")
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Ukuran gambar terlalu besar.")
    image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise HTTPException(status_code=400, detail="Gambar tidak bisa dibaca. Gunakan JPEG/PNG.")
    return image


def detect_faces(
    image: np.ndarray,
    min_face_size: int = 30,
) -> tuple[list[dict], tuple[int, int]]:
    """Return (faces, original_size). Coordinates are in original pixels."""
    if detector is None:
        raise RuntimeError("Detector not loaded")

    original_height, original_width = image.shape[:2]
    working = image
    ratio = 1.0
    if original_width > MAX_IMAGE_WIDTH:
        ratio = MAX_IMAGE_WIDTH / original_width
        working = cv2.resize(
            image,
            (MAX_IMAGE_WIDTH, int(original_height * ratio)),
            interpolation=cv2.INTER_AREA,
        )

    working_height, working_width = working.shape[:2]
    with detector_lock:
        detector.setInputSize((working_width, working_height))
        _, detected = detector.detect(working)

    faces: list[dict] = []
    if detected is not None:
        for row in detected:
            x, y, w, h = (float(value) for value in row[:4])
            score = float(row[-1])
            if w < min_face_size or h < min_face_size:
                continue
            faces.append(
                {
                    "face_index": 0,
                    "x": int(round(x / ratio)),
                    "y": int(round(y / ratio)),
                    "width": int(round(w / ratio)),
                    "height": int(round(h / ratio)),
                    "confidence": round(score, 4),
                }
            )

    faces.sort(key=lambda face: (face["y"], face["x"]))
    for index, face in enumerate(faces):
        face["face_index"] = index + 1
    return faces, (original_width, original_height)


@app.post("/detect")
async def detect(
    image: UploadFile = File(...),
    min_face_size: int = Query(30, ge=10, le=500, description="Minimum face size in pixels"),
) -> dict:
    raw = await image.read()
    frame = _decode_image(raw)
    faces, (width, height) = detect_faces(frame, min_face_size=min_face_size)
    return {
        "detector": DETECTOR_NAME,
        "model_version": MODEL_VERSION,
        "simulation": False,
        "identity_matching": "not_performed",
        "image": {"width": width, "height": height},
        "face_count": len(faces),
        "faces": faces,
    }
