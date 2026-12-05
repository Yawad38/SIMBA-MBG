import io
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def _encode(image: np.ndarray, ext: str = ".jpg") -> bytes:
    ok, buffer = cv2.imencode(ext, image)
    assert ok
    return buffer.tobytes()


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["mode"] == "real_detection"
    assert payload["identity_matching"] == "not_performed"


def test_blank_image_has_no_faces(client):
    blank = np.full((240, 320, 3), 255, dtype=np.uint8)
    response = client.post(
        "/detect",
        files={"image": ("blank.jpg", io.BytesIO(_encode(blank)), "image/jpeg")},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["face_count"] == 0
    assert payload["faces"] == []
    assert payload["simulation"] is False


def test_invalid_image_is_rejected(client):
    response = client.post(
        "/detect",
        files={"image": ("not-an-image.txt", io.BytesIO(b"hello"), "text/plain")},
    )
    assert response.status_code == 400


def test_synthetic_classroom_detects_multiple_faces(client):
    sample = Path(__file__).resolve().parent.parent / "samples" / "classroom-synthetic.jpg"
    if not sample.exists():
        pytest.skip("synthetic classroom sample not generated")
    response = client.post(
        "/detect",
        files={"image": ("classroom.jpg", io.BytesIO(sample.read_bytes()), "image/jpeg")},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["face_count"] >= 10
    assert len(payload["faces"]) == payload["face_count"]
    assert payload["identity_matching"] == "not_performed"
