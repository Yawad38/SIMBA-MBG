"""
Build a synthetic classroom test image from public Random User portraits.

This is TEST DATA ONLY. It is not used to train any model.

Usage:
    python3 samples/make_synthetic_classroom.py
    # writes samples/classroom-synthetic.jpg

The image is a 4x3 grid of frontal portraits on a classroom-like background,
which lets us verify that the OpenCV detector finds multiple faces.
"""

from __future__ import annotations

import io
import urllib.request
from pathlib import Path

import cv2
import numpy as np

SAMPLES = Path(__file__).resolve().parent
OUTPUT = SAMPLES / "classroom-synthetic.jpg"

PORTRAITS = [
    "https://randomuser.me/api/portraits/women/1.jpg",
    "https://randomuser.me/api/portraits/men/2.jpg",
    "https://randomuser.me/api/portraits/women/3.jpg",
    "https://randomuser.me/api/portraits/men/4.jpg",
    "https://randomuser.me/api/portraits/women/5.jpg",
    "https://randomuser.me/api/portraits/men/6.jpg",
    "https://randomuser.me/api/portraits/women/7.jpg",
    "https://randomuser.me/api/portraits/men/8.jpg",
    "https://randomuser.me/api/portraits/women/9.jpg",
    "https://randomuser.me/api/portraits/men/10.jpg",
    "https://randomuser.me/api/portraits/women/11.jpg",
    "https://randomuser.me/api/portraits/men/12.jpg",
]

CELL_W, CELL_H = 180, 180
COLS, ROWS = 4, 3
MARGIN_X, MARGIN_Y = 40, 60
CANVAS_W = MARGIN_X * 2 + COLS * CELL_W
CANVAS_H = MARGIN_Y * 2 + ROWS * CELL_H


def fetch(url: str) -> np.ndarray:
    with urllib.request.urlopen(url, timeout=20) as response:
        data = response.read()
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise RuntimeError(f"Could not decode {url}")
    return image


def main() -> None:
    canvas = np.full((CANVAS_H, CANVAS_W, 3), (235, 230, 220), dtype=np.uint8)

    # Simple classroom backdrop: board + desk rows.
    cv2.rectangle(canvas, (30, 10), (CANVAS_W - 30, 45), (70, 110, 80), -1)
    cv2.putText(canvas, "KELAS 7A - DATA SINTETIS", (48, 36),
                cv2.FONT_HERSHEY_SIMPLEX, 0.7, (240, 240, 240), 2, cv2.LINE_AA)
    for row in range(ROWS):
        y = MARGIN_Y + row * CELL_H + CELL_H - 12
        cv2.line(canvas, (20, y), (CANVAS_W - 20, y), (140, 110, 80), 8)

    for index, url in enumerate(PORTRAITS):
        row, col = divmod(index, COLS)
        portrait = fetch(url)
        portrait = cv2.resize(portrait, (CELL_W - 20, CELL_H - 30), interpolation=cv2.INTER_AREA)

        # Slight brightness variation makes the synthetic image less uniform.
        factor = 0.9 + (index % 4) * 0.05
        portrait = np.clip(portrait.astype(np.float32) * factor, 0, 255).astype(np.uint8)

        x = MARGIN_X + col * CELL_W + 10
        y = MARGIN_Y + row * CELL_H + 10
        canvas[y:y + portrait.shape[0], x:x + portrait.shape[1]] = portrait
        cv2.rectangle(canvas, (x - 3, y - 3),
                      (x + portrait.shape[1] + 3, y + portrait.shape[0] + 3),
                      (90, 90, 90), 2)

    ok, buffer = cv2.imencode(".jpg", canvas, [cv2.IMWRITE_JPEG_QUALITY, 92])
    if not ok:
        raise RuntimeError("Could not encode output image")
    OUTPUT.write_bytes(buffer.tobytes())
    print(f"Wrote {OUTPUT} ({CANVAS_W}x{CANVAS_H}) with {len(PORTRAITS)} synthetic portraits")


if __name__ == "__main__":
    main()
