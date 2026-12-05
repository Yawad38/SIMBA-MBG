# SIMBA MBG — CV Service

Small FastAPI service that performs **real face detection** on an image using a
pretrained OpenCV YuNet detector.

- ✅ Real detection: returns face count and bounding boxes.
- ❌ No student identification. Teachers review and assign detections manually.
- ❌ No training. The pretrained YuNet model is shipped as ONNX.
- ❌ No photo storage. Images are processed in memory and discarded.

## Run

```bash
cd cv-service
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app:app --host 0.0.0.0 --port 8001
```

Health check:

```bash
curl http://localhost:8001/health
```

Detect faces:

```bash
curl -X POST http://localhost:8001/detect \
  -F "image=@samples/classroom-synthetic.jpg"
```

Response:

```json
{
  "detector": "opencv-yunet",
  "model_version": "opencv-yunet-2023mar",
  "simulation": false,
  "identity_matching": "not_performed",
  "image": { "width": 800, "height": 660 },
  "face_count": 12,
  "faces": [
    { "face_index": 1, "x": 80, "y": 60, "width": 64, "height": 64, "confidence": 0.94 }
  ]
}
```

## Test

```bash
cd cv-service
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest -q
```

## Synthetic attendance integration test

The root-level `tests/synthetic-attendance.integration.test.ts` sends the
classroom fixture through the real CV service, maps detected boxes to synthetic
roster entries by their known grid tiles, evaluates eligibility, and writes
temporary attendance records. This is fixture metadata mapping, **not face
recognition**. Undetected students stay in `PENDING_REVIEW`; the test marks one
absent only after a simulated teacher review. Run it only against a local test
database with `test` in its name and a separately seeded demo dataset:

```bash
RUN_SYNTHETIC_ATTENDANCE_INTEGRATION=1 \
DATABASE_URL="postgresql://.../simba_test" \
CV_SERVICE_URL="http://localhost:8001" \
npx tsx --test tests/synthetic-attendance.integration.test.ts
```

The test deletes the attendance batch and review audit record it creates.

## Configuration

| Env | Default | Purpose |
|---|---|---|
| `FACE_MODEL_PATH` | `models/face_detection_yunet_2023mar.onnx` | Detector model |
| `MAX_IMAGE_BYTES` | `10485760` (10 MB) | Upload size limit |
| `MAX_IMAGE_WIDTH` | `2000` | Downscale large images before detection |
| `FACE_SCORE_THRESHOLD` | `0.8` | Minimum detector confidence |
| `FACE_NMS_THRESHOLD` | `0.3` | Non-maximum suppression threshold |
| `CORS_ORIGINS` | `http://localhost:3000` | Allowed browser origins |

## Why no training?

Face detection models are already trained on large public datasets. Creating
synthetic images to train a detector from scratch would take time, need a GPU,
and perform worse than the pretrained YuNet model. Use synthetic images only to
**test** the pipeline, not to train it.

Identity is never inferred from detections. Assigning a face to a student must
be reviewed manually by an authorized teacher; missing detections remain under
review and are not automatically recorded as absences.
