ALTER TABLE "AttendanceBatch"
ADD COLUMN "faceDetections" JSONB;

CREATE UNIQUE INDEX "AttendanceRecord_batchId_faceIndex_key"
ON "AttendanceRecord"("batchId", "faceIndex");
