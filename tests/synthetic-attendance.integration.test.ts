import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import test from "node:test";
import { evaluateEligibility } from "../src/lib/eligibility";

type Face = {
  face_index: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

type DetectionResponse = {
  detector: string;
  model_version: string;
  face_count: number;
  faces: Face[];
};

type FixtureManifest = {
  image: string;
  grid: {
    columns: number;
    rows: number;
    cell_width: number;
    cell_height: number;
    margin_x: number;
    margin_y: number;
  };
  tile_students: { tile: number; nisn: string }[];
};

const enabled = process.env.RUN_SYNTHETIC_ATTENDANCE_INTEGRATION === "1";

test(
  "real CV detections create reviewable synthetic attendance records",
  { skip: !enabled },
  async () => {
    const databaseUrl = process.env.DATABASE_URL;
    assert.ok(databaseUrl, "DATABASE_URL is required for this integration test");
    const database = new URL(databaseUrl);
    assert.ok(
      ["localhost", "127.0.0.1", "[::1]"].includes(database.hostname) &&
        /test/i.test(database.pathname),
      "Use a local database with 'test' in its name; production databases are not allowed",
    );

    const manifestPath = new URL("./fixtures/classroom-synthetic-manifest.json", import.meta.url);
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as FixtureManifest;
    const imagePath = fileURLToPath(new URL(`../${manifest.image}`, import.meta.url));
    const imageBytes = await readFile(imagePath);
    const image = new Blob([imageBytes], { type: "image/jpeg" });
    const form = new FormData();
    form.append("image", image, "classroom-synthetic.jpg");

    const cvServiceUrl = (process.env.CV_SERVICE_URL ?? "http://localhost:8001").replace(/\/$/, "");
    const response = await fetch(`${cvServiceUrl}/detect`, { method: "POST", body: form });
    assert.equal(response.status, 200, "CV service should accept the synthetic classroom image");
    const detection = (await response.json()) as DetectionResponse;
    assert.equal(detection.face_count, 12);
    assert.equal(detection.faces.length, detection.face_count);

    const tileToNisn = new Map(manifest.tile_students.map(({ tile, nisn }) => [tile, nisn]));
    const detectedByNisn = new Map<string, Face>();
    for (const face of detection.faces) {
      const centerX = face.x + face.width / 2;
      const centerY = face.y + face.height / 2;
      const column = Math.floor((centerX - manifest.grid.margin_x) / manifest.grid.cell_width);
      const row = Math.floor((centerY - manifest.grid.margin_y) / manifest.grid.cell_height);
      assert.ok(column >= 0 && column < manifest.grid.columns, "detected face must fall in a fixture tile");
      assert.ok(row >= 0 && row < manifest.grid.rows, "detected face must fall in a fixture tile");

      const tile = row * manifest.grid.columns + column + 1;
      const nisn = tileToNisn.get(tile);
      assert.ok(nisn, `fixture tile ${tile} must map to a synthetic student`);
      assert.equal(detectedByNisn.has(nisn), false, `tile ${tile} must contain only one detected face`);
      detectedByNisn.set(nisn, face);
    }

    const prisma = new PrismaClient();
    let batchId: string | undefined;
    let reviewedRecordId: string | undefined;
    try {
      const classRow = await prisma.class.findUnique({
        where: { code: "CLS-BKT-001-7A-2026" },
        include: {
          school: { include: { sppg: true } },
          students: { where: { deletedAt: null }, orderBy: { nisn: "asc" } },
        },
      });
      assert.ok(classRow, "Synthetic seed must include the demo class");
      assert.ok(classRow.homeroomTeacherId, "Synthetic class must have a homeroom teacher");
      assert.equal(classRow.students.length, 32, "Synthetic seed must include 32 students");

      const studentsByNisn = new Map(classRow.students.map((student) => [student.nisn, student]));
      assert.equal(detectedByNisn.size, 12);
      for (const nisn of detectedByNisn.keys()) {
        assert.ok(studentsByNisn.has(nisn), `fixture references unknown student ${nisn}`);
      }

      const eligibilityByStudentId = new Map(
        classRow.students.map((student) => [
          student.id,
          evaluateEligibility({
            isActive: student.isActive,
            desil: student.desil,
            schoolActive: classRow.school.isActive,
            sppgActive: classRow.school.sppg?.isActive ?? false,
          }),
        ]),
      );
      const matchedStudents = [...detectedByNisn.keys()].map((nisn) => studentsByNisn.get(nisn)!);
      const eligibleMatched = matchedStudents.filter(
        (student) => eligibilityByStudentId.get(student.id)?.eligible,
      );
      const ineligibleMatched = matchedStudents.filter(
        (student) => !eligibilityByStudentId.get(student.id)?.eligible,
      );
      assert.equal(eligibleMatched.length, 6);
      assert.equal(ineligibleMatched.length, 6);

      const absentStudent = studentsByNisn.get("9000000019");
      assert.ok(absentStudent, "Synthetic seed must include the absence-review student");
      assert.equal(detectedByNisn.has(absentStudent.nisn), false);

      const batch = await prisma.attendanceBatch.create({
        data: {
          code: `SYNTHETIC-CV-${Date.now()}`,
          classId: classRow.id,
          schoolId: classRow.schoolId,
          attendanceDate: new Date(),
          status: "NEEDS_REVIEW",
          totalFacesDetected: detection.face_count,
          totalMatched: detectedByNisn.size,
          totalUnidentified: 0,
          modelName: `${detection.detector}-fixture-map`,
          modelVersion: detection.model_version,
          simulation: true,
          uploadedById: classRow.homeroomTeacherId,
          records: {
            create: classRow.students.map((student) => {
              const face = detectedByNisn.get(student.nisn);
              return {
                studentId: student.id,
                status: face ? "PRESENT" : "PENDING_REVIEW",
                method: "SIMULATED",
                faceIndex: face?.face_index ?? null,
                note: face
                  ? "Synthetic fixture position mapping; not facial identification."
                  : "Not detected; teacher review required before marking absent.",
              };
            }),
          },
        },
      });
      batchId = batch.id;

      const absentRecord = await prisma.attendanceRecord.findUniqueOrThrow({
        where: {
          batchId_studentId: {
            batchId: batch.id,
            studentId: absentStudent.id,
          },
        },
      });
      const reviewed = await prisma.attendanceRecord.update({
        where: { id: absentRecord.id },
        data: {
          status: "ABSENT",
          method: "MANUAL",
          note: "Absence confirmed by teacher in synthetic test.",
          verifiedById: classRow.homeroomTeacherId,
          verifiedAt: new Date(),
        },
      });
      reviewedRecordId = reviewed.id;
      await prisma.auditLog.create({
        data: {
          actorId: classRow.homeroomTeacherId,
          action: "ATTENDANCE_REVIEWED",
          entityType: "AttendanceRecord",
          entityId: reviewed.id,
          before: { status: "PENDING_REVIEW" },
          after: { status: "ABSENT", method: "MANUAL" },
        },
      });

      const records = await prisma.attendanceRecord.findMany({
        where: { batchId: batch.id },
        include: { student: true },
      });
      const count = (status: (typeof records)[number]["status"]) =>
        records.filter((record) => record.status === status).length;
      const eligiblePresent = records.filter(
        (record) =>
          record.status === "PRESENT" &&
          eligibilityByStudentId.get(record.studentId)?.eligible,
      ).length;
      const ineligiblePresent = records.filter(
        (record) =>
          record.status === "PRESENT" &&
          !eligibilityByStudentId.get(record.studentId)?.eligible,
      ).length;

      assert.equal(records.length, 32);
      assert.equal(count("PRESENT"), 12);
      assert.equal(count("ABSENT"), 1);
      assert.equal(count("PENDING_REVIEW"), 19);
      assert.equal(eligiblePresent, 6);
      assert.equal(ineligiblePresent, 6);
      assert.equal(reviewed.method, "MANUAL");

      console.log(
        "Synthetic CV attendance result:",
        JSON.stringify({
          detected_faces: detection.face_count,
          present: count("PRESENT"),
          present_eligible: eligiblePresent,
          present_ineligible: ineligiblePresent,
          absent_teacher_confirmed: count("ABSENT"),
          pending_review: count("PENDING_REVIEW"),
        }),
      );
    } finally {
      if (reviewedRecordId) {
        await prisma.auditLog.deleteMany({
          where: { entityType: "AttendanceRecord", entityId: reviewedRecordId },
        });
      }
      if (batchId) {
        await prisma.attendanceBatch.deleteMany({ where: { id: batchId } });
      }
      await prisma.$disconnect();
    }
  },
);
