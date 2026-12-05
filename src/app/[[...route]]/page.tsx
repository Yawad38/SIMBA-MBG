"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

type Role = "PUBLIC" | "HOMEROOM_TEACHER" | "SPPG" | "SCHOOL" | "BGN";
type AttendanceStatus = "present" | "sick" | "excused" | "absent" | "pending";
type Screen =
  | "overview"
  | "attendance"
  | "history"
  | "portions"
  | "delivery"
  | "order"
  | "students"
  | "report"
  | "audit"
  | "login"
  | "notFound";

type Student = { id: number; status: AttendanceStatus };
type AttendanceApiStatus = "PENDING_REVIEW" | "PRESENT" | "SICK" | "EXCUSED" | "ABSENT" | "UNKNOWN";
type ReviewDraftStatus = "" | "PRESENT" | "SICK" | "EXCUSED" | "ABSENT";
type AttendanceClass = { id: string; code: string; name: string; student_count: number };
type AttendanceFace = { face_index: number; x: number; y: number; width: number; height: number; confidence: number };
type AttendanceRecord = {
  id?: string;
  student_id: string;
  nisn: string;
  full_name: string;
  status: AttendanceApiStatus;
  method: string;
  face_index: number | null;
  note: string | null;
  eligibility: { eligible: boolean; reasons: string[] };
};
type AttendanceBatch = {
  id: string;
  code: string;
  status: string;
  attendance_date: string;
  class: { id: string; code: string; name: string };
  cv_mode: string;
  model_name: string;
  model_version: string;
  simulation: boolean;
  total_faces_detected: number;
  total_matched: number;
  total_unidentified: number;
  detections: { image: { width: number; height: number }; face_count: number; faces: AttendanceFace[] } | null;
  records: AttendanceRecord[];
};
type DemoState = {
  attendanceStarted: boolean;
  attendanceSubmitted: boolean;
  students: Student[];
  deliveryStatus: "ready" | "sent" | "received";
  deliveryProof: boolean;
};
type PortionRow = {
  school: { id: string; code: string; name: string };
  attendance_date: string;
  target_portions: number;
  real_portions: number;
  buffer_portions: number;
  total_portions: number;
  calculation_source: string;
};

const schools = [
  { name: "SMPN 1 Bukittinggi", target: 240, real: 222, status: "Terverifikasi" },
  { name: "SDN 01 Bukittinggi", target: 180, real: 164, status: "Terverifikasi" },
  { name: "SDN 03 Pakan Kurai", target: 170, real: 152, status: "Terverifikasi" },
  { name: "SDN 04 Tarok Dipo", target: 160, real: 145, status: "Terverifikasi" },
  { name: "SMPN 2 Bukittinggi", target: 190, real: 176, status: "Terverifikasi" },
  { name: "SDN 05 Campago", target: 170, real: 154, status: "Terverifikasi" },
  { name: "SDN 07 Kubu Gulai Bancah", target: 150, real: 136, status: "Terverifikasi" },
  { name: "SDN 08 Kayu Kubu", target: 160, real: 135, status: "Terverifikasi" },
];

const initialState: DemoState = {
  attendanceStarted: false,
  attendanceSubmitted: false,
  students: Array.from({ length: 32 }, (_, index) => ({
    id: index + 1,
    status: index < 28 ? "present" : "pending",
  })),
  deliveryStatus: "ready",
  deliveryProof: false,
};

function csrfToken(): string | null {
  const value = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith("simba_csrf="))
    ?.split("=")
    .slice(1)
    .join("=");
  return value ? decodeURIComponent(value) : null;
}

function localDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const roleDetails: Record<Role, { label: string; name: string; initials: string }> = {
  PUBLIC: { label: "Publik", name: "Masyarakat", initials: "PU" },
  HOMEROOM_TEACHER: { label: "Wali Kelas", name: "Ibu Rahmawati", initials: "WK" },
  SPPG: { label: "SPPG / Dapur", name: "SPPG Bukittinggi", initials: "SP" },
  SCHOOL: { label: "Sekolah", name: "SMPN 1 Bukittinggi", initials: "SK" },
  BGN: { label: "Pemerintah BGN", name: "Pemerintah BGN", initials: "BG" },
};

const navByRole: Record<Role, { screen: Screen; label: string; icon: string }[]> = {
  PUBLIC: [
    { screen: "overview", label: "Transparansi", icon: "◫" },
    { screen: "history", label: "Metodologi", icon: "≡" },
  ],
  HOMEROOM_TEACHER: [
    { screen: "overview", label: "Beranda", icon: "⌂" },
    { screen: "attendance", label: "Presensi", icon: "▣" },
    { screen: "history", label: "Riwayat", icon: "◷" },
  ],
  SPPG: [
    { screen: "overview", label: "Ringkasan", icon: "⌂" },
    { screen: "portions", label: "Porsi Hari Ini", icon: "▦" },
    { screen: "delivery", label: "Pengiriman", icon: "⇢" },
    { screen: "history", label: "Riwayat", icon: "◷" },
    { screen: "order", label: "Lembar Order", icon: "▤" },
  ],
  SCHOOL: [
    { screen: "overview", label: "Beranda", icon: "⌂" },
    { screen: "students", label: "Data Siswa", icon: "♧" },
    { screen: "report", label: "Laporan Bulanan", icon: "▤" },
    { screen: "delivery", label: "Pengiriman", icon: "⇢" },
  ],
  BGN: [
    { screen: "overview", label: "Dasbor Nasional", icon: "⌂" },
    { screen: "audit", label: "Audit Nasional", icon: "◎" },
    { screen: "history", label: "Aturan Desil", icon: "≡" },
  ],
};

const screenTitles: Record<Screen, string> = {
  overview: "Ringkasan",
  attendance: "Presensi Foto Kelas",
  history: "Riwayat & informasi",
  portions: "Porsi Riil Hari Ini",
  delivery: "Konfirmasi Pengiriman",
  order: "Lembar Order Produksi",
  students: "Data Siswa",
  report: "Laporan Bulanan",
  audit: "Audit Nasional",
  login: "Masuk",
  notFound: "Halaman tidak ditemukan",
};

const pathsByRole: Record<Role, Partial<Record<Screen, string>>> = {
  PUBLIC: { overview: "/", history: "/publik/metodologi" },
  HOMEROOM_TEACHER: { overview: "/wali/beranda", attendance: "/wali/presensi", history: "/wali/riwayat" },
  SPPG: { overview: "/sppg/beranda", portions: "/sppg/porsi-hari-ini", delivery: "/sppg/pengiriman", history: "/sppg/riwayat", order: "/sppg/lembar-order" },
  SCHOOL: { overview: "/sekolah/beranda", students: "/sekolah/data-siswa", report: "/sekolah/laporan-bulanan", delivery: "/sekolah/pengiriman" },
  BGN: { overview: "/bgn/beranda", audit: "/bgn/audit-nasional", history: "/bgn/aturan-desil" },
};

const routesByPath: Record<string, { role: Role; screen: Screen }> = {
  "/": { role: "PUBLIC", screen: "overview" },
  "/transparansi": { role: "PUBLIC", screen: "overview" },
  "/publik/metodologi": { role: "PUBLIC", screen: "history" },
  "/masuk": { role: "PUBLIC", screen: "login" },
  ...Object.entries(pathsByRole).flatMap(([role, paths]) =>
    Object.entries(paths).map(([screen, path]) => [path, { role: role as Role, screen: screen as Screen }] as const),
  ).reduce<Record<string, { role: Role; screen: Screen }>>((routes, [path, route]) => {
    routes[path] = route;
    return routes;
  }, {}),
};

function routeFromPath(pathname: string) {
  return routesByPath[pathname] ?? { role: "PUBLIC" as Role, screen: "notFound" as Screen };
}

function routePath(role: Role, screen: Screen) {
  if (screen === "login") return "/masuk";
  return pathsByRole[role][screen] ?? pathsByRole[role].overview ?? "/";
}

function pageTitle(role: Role, screen: Screen) {
  if (screen === "history") {
    if (role === "PUBLIC") return "Metodologi";
    if (role === "HOMEROOM_TEACHER") return "Riwayat Presensi";
    if (role === "SPPG") return "Riwayat Pengiriman";
    if (role === "BGN") return "Aturan Desil";
  }
  return screenTitles[screen];
}

function Icon({ children }: { children: string }) {
  return <span aria-hidden="true" className="nav-icon">{children}</span>;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("id-ID").format(value);
}

function LoginScreen({ onLogin, onPublic }: { onLogin: (name: string, password: string) => Promise<void>; onPublic: () => void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");

  return (
    <section className="login-layout">
      <div className="login-intro">
        <p className="eyebrow">PORTAL SIMBA MBG · BUKITTINGGI</p>
        <h1>Selamat datang.</h1>
        <p>Sistem informasi logistik untuk membantu pencatatan presensi dan penyaluran Makan Bergizi Gratis.</p>
        <div className="login-facts">
          <div><strong>08.30</strong>Cut-off presensi</div>
          <div><strong>08</strong>Sekolah mitra demo</div>
        </div>
      </div>
      <div className="login-options">
        <p className="eyebrow">AKUN SIMBA MBG</p>
        <h2>Masuk ke akun</h2>
        <p>Masukkan nama pengguna dan kata sandi akun yang terdaftar.</p>
        <form className="login-form" onSubmit={(event) => { event.preventDefault(); void onLogin(name, password); }}>
          <label htmlFor="login-name">Nama pengguna</label>
          <input
            id="login-name"
            name="name"
            type="text"
            autoComplete="username"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nama akun atau username"
            required
          />
          <label htmlFor="login-password">Kata sandi</label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          <button className="primary-button" type="submit">Masuk</button>
        </form>
        <div className="login-demo-note">Akun demo tersimpan di database. Kata sandi diverifikasi dalam bentuk hash dan tidak disimpan sebagai teks biasa.</div>
        <button className="login-public" onClick={onPublic}>← Kembali ke transparansi publik</button>
      </div>
    </section>
  );
}

function NotFoundScreen({ onHome }: { onHome: () => void }) {
  return (
    <section className="not-found">
      <span className="not-found-code">404 · HALAMAN TIDAK DITEMUKAN</span>
      <h1>Halaman ini belum tersedia.</h1>
      <p>Alamat yang dibuka tidak sesuai dengan halaman demo SIMBA MBG yang tersedia.</p>
      <button className="primary-button" onClick={onHome}>Kembali ke transparansi publik <span>→</span></button>
    </section>
  );
}

export default function Home() {
  const pathname = usePathname();
  const currentRoute = routeFromPath(pathname);
  const [role, setRole] = useState<Role>(currentRoute.role);
  const [screen, setScreen] = useState<Screen>(currentRoute.screen);
  const [state, setState] = useState<DemoState>(initialState);
  const [attendanceClasses, setAttendanceClasses] = useState<AttendanceClass[]>([]);
  const [selectedAttendanceClass, setSelectedAttendanceClass] = useState("");
  const [attendanceBatch, setAttendanceBatch] = useState<AttendanceBatch | null>(null);
  const [attendancePhotoUrl, setAttendancePhotoUrl] = useState("");
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [notice, setNotice] = useState("");
  const [uploadName, setUploadName] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [courier, setCourier] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [receiver, setReceiver] = useState("");
  const [proofName, setProofName] = useState("");
  const [portionRows, setPortionRows] = useState<PortionRow[]>([]);
  const [operationDate, setOperationDate] = useState("");
  const [appMode, setAppMode] = useState<"demo" | "production">("demo");
  const [deliveryId, setDeliveryId] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);

  useEffect(() => {
    const route = routeFromPath(pathname);
    setRole(route.role);
    setScreen(route.screen);
    setShowLogin(false);
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    setHydrated(true);
    fetch("/api/v1/demo-version")
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (payload?.data?.app_mode === "production") setAppMode("production");
      })
      .catch(() => {});
    fetch("/api/v1/public/statistics")
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (payload?.data) {
          setOperationDate(payload.data.attendance_date ?? "");
          setNotice("");
        }
      })
      .catch(() => setNotice("Statistik publik belum dapat dimuat dari backend."));
  }, []);

  useEffect(() => {
    if (role === "PUBLIC" || !operationDate) return;
    let active = true;
    fetch(`/api/v1/portions?attendance_date=${operationDate}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message ?? "Porsi tidak dapat dimuat.");
        if (!Array.isArray(payload?.data)) throw new Error("Respons porsi tidak valid.");
        return payload.data as PortionRow[];
      })
      .then((rows) => {
        if (active) setPortionRows(rows);
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Porsi tidak dapat dimuat.");
      });
    return () => { active = false; };
  }, [role, operationDate]);

  useEffect(() => {
    if (role !== "SPPG" && role !== "SCHOOL") return;
    let active = true;
    fetch("/api/v1/deliveries", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message ?? "Pengiriman tidak dapat dimuat.");
        return Array.isArray(payload?.data) ? payload.data as Array<{ id: string; status: "DRAFT" | "SENT" | "RECEIVED" | "CANCELED" }> : [];
      })
      .then((deliveries) => {
        if (!active) return;
        const delivery = deliveries[0];
        if (!delivery) return;
        setDeliveryId(delivery.id);
        setState((current) => ({
          ...current,
          deliveryStatus: delivery.status === "RECEIVED" ? "received" : delivery.status === "SENT" ? "sent" : "ready",
        }));
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Pengiriman tidak dapat dimuat.");
      });
    return () => { active = false; };
  }, [role, screen]);

  useEffect(() => {
    if (role !== "HOMEROOM_TEACHER" || screen !== "attendance") return;
    let active = true;
    fetch("/api/v1/attendance/classes", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message ?? "Daftar kelas tidak dapat dimuat.");
        return payload?.data as AttendanceClass[] | undefined;
      })
      .then((classes) => {
        if (!active) return;
        const available = classes ?? [];
        setAttendanceClasses(available);
        setSelectedAttendanceClass((current) =>
          available.some((classRow) => classRow.id === current) ? current : available[0]?.id ?? "",
        );
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Daftar kelas tidak dapat dimuat.");
      });
    return () => {
      active = false;
    };
  }, [role, screen]);

  useEffect(() => {
    if (role !== "HOMEROOM_TEACHER" || screen !== "attendance" || !selectedAttendanceClass || attendanceBatch) return;
    let active = true;
    const date = localDateString();
    fetch(`/api/v1/attendance/batches?attendance_date=${date}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message ?? "Batch presensi tidak dapat dimuat.");
        return payload?.data as { id: string; class: { id: string } }[] | undefined;
      })
      .then(async (batches) => {
        const existing = batches?.find((batch) => batch.class.id === selectedAttendanceClass);
        if (!existing) return null;
        const response = await fetch(`/api/v1/attendance/batches/${existing.id}`, { cache: "no-store" });
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message ?? "Detail presensi tidak dapat dimuat.");
        return payload?.data as AttendanceBatch;
      })
      .then((batch) => {
        if (active && batch) {
          setAttendanceBatch(batch);
          setState((current) => ({ ...current, attendanceStarted: true, attendanceSubmitted: batch.status === "VERIFIED" }));
          setNotice("Batch hari ini dimuat. Foto tidak disimpan; cocokkan wajah berdasarkan nomor deteksi dan tinjau manual.");
        }
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Batch presensi tidak dapat dimuat.");
      });
    return () => {
      active = false;
    };
  }, [role, screen, selectedAttendanceClass, attendanceBatch]);

  useEffect(() => {
    if (!attendancePhotoUrl) return;
    return () => URL.revokeObjectURL(attendancePhotoUrl);
  }, [attendancePhotoUrl]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const totals = useMemo(
    () => portionRows.length
      ? portionRows.reduce(
          (sum, row) => ({ target: sum.target + row.target_portions, real: sum.real + row.real_portions }),
          { target: 0, real: 0 },
        )
      : schools.reduce((sum, school) => ({ target: sum.target + school.target, real: sum.real + school.real }), { target: 0, real: 0 }),
    [portionRows],
  );
  const attendanceTotals = useMemo(
    () => {
      if (attendanceBatch) {
        return attendanceBatch.records.reduce((totals, record) => {
          if (record.status === "PRESENT") totals.present += 1;
          else if (record.status === "SICK") totals.sick += 1;
          else if (record.status === "EXCUSED") totals.excused += 1;
          else if (record.status === "ABSENT") totals.absent += 1;
          else totals.pending += 1;
          return totals;
        }, { present: 0, sick: 0, excused: 0, absent: 0, pending: 0 });
      }
      return state.students.reduce((totals, student) => {
        totals[student.status] += 1;
        return totals;
      }, { present: 0, sick: 0, excused: 0, absent: 0, pending: 0 });
    },
    [attendanceBatch, state.students],
  );
  const currentRole = roleDetails[role];

  async function loginAs(nextRole: Role) {
    window.location.assign("/masuk");
  }

  async function login(name: string, password: string) {
    const response = await fetch("/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, password }),
    });
    const payload = await response.json();
    if (!response.ok) {
      setNotice(payload?.error?.message ?? "Login gagal.");
      return;
    }
    // Session cookie (httpOnly) + CSRF cookie (double-submit header) are set server-side.
    window.location.assign(routePath(payload.data.user.role as Role, "overview"));
  }

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setNotice("Gunakan foto JPEG, PNG, atau WebP.");
      return;
    }
    if (!selectedAttendanceClass) {
      setNotice("Pilih kelas sebelum mengunggah foto.");
      return;
    }
    setUploadName(file.name);
    setAttendanceBusy(true);

    try {
      const form = new FormData();
      form.append("image", file);
      form.append("class_id", selectedAttendanceClass);
      form.append("attendance_date", localDateString());
      const csrf = csrfToken();
      const response = await fetch("/api/v1/attendance/batches", {
        method: "POST",
        headers: {
          "idempotency-key": crypto.randomUUID(),
          ...(csrf ? { "x-csrf-token": csrf } : {}),
        },
        body: form,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setNotice(payload?.error?.message ?? "Presensi tidak dapat dibuat.");
        return;
      }
      const batch = payload?.data as AttendanceBatch | undefined;
      if (!batch) {
        setNotice("Respons presensi dari server tidak valid.");
        return;
      }
      setAttendanceBatch(batch);
      setAttendancePhotoUrl(URL.createObjectURL(file));
      setState((current) => ({ ...current, attendanceStarted: true, attendanceSubmitted: false }));
      setNotice(`${batch.total_faces_detected} wajah terdeteksi. Identitas tidak ditebak; tinjau dan tautkan wajah secara manual.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Layanan computer vision tidak tersedia.");
    } finally {
      setAttendanceBusy(false);
    }
  }

  async function reviewStudent(
    studentId: string,
    status: Exclude<AttendanceApiStatus, "PENDING_REVIEW" | "UNKNOWN">,
    faceIndex: number | null,
    note: string,
  ) {
    if (!attendanceBatch) return;
    const csrf = csrfToken();
    try {
      const response = await fetch(`/api/v1/attendance/batches/${attendanceBatch.id}/review`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(csrf ? { "x-csrf-token": csrf } : {}),
        },
        body: JSON.stringify({
          student_id: studentId,
          status,
          face_index: status === "PRESENT" ? faceIndex : null,
          note,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error?.message ?? "Tinjauan presensi gagal disimpan.");
      setAttendanceBatch((current) => current ? {
        ...current,
        total_matched: payload.data.total_matched,
        total_unidentified: payload.data.total_unidentified,
        records: current.records.map((record) => record.student_id === studentId
          ? {
              ...record,
              status: payload.data.status,
              method: payload.data.method,
              face_index: payload.data.face_index,
              note: payload.data.note,
            }
          : record),
      } : current);
      setNotice("Tinjauan presensi berhasil disimpan.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Tinjauan presensi gagal disimpan.");
    }
  }

  async function submitAttendance() {
    if (!attendanceBatch) {
      setNotice("Unggah foto dan buat batch presensi terlebih dahulu.");
      return;
    }
    if (attendanceTotals.pending > 0) {
      setNotice(`Masih ada ${attendanceTotals.pending} data yang belum ditinjau.`);
      return;
    }
    const csrf = csrfToken();
    try {
      const response = await fetch(`/api/v1/attendance/batches/${attendanceBatch.id}/finalize`, {
        method: "POST",
        headers: csrf ? { "x-csrf-token": csrf } : undefined,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error?.message ?? "Presensi gagal difinalisasi.");
      setAttendanceBatch((current) => current ? { ...current, status: "VERIFIED" } : current);
      setState((current) => ({ ...current, attendanceSubmitted: true }));
      setNotice(`Presensi tercatat: ${attendanceTotals.present} hadir, ${attendanceTotals.sick} sakit, ${attendanceTotals.excused} izin, ${attendanceTotals.absent} alpa.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Presensi gagal difinalisasi.");
    }
  }

  async function saveDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!courier.trim() || !vehicle.trim()) {
      setNotice("Nama kurir dan nomor kendaraan wajib diisi.");
      return;
    }
    if (!deliveryId) {
      setNotice("Pengiriman belum tersedia untuk status berangkat.");
      return;
    }
    const csrf = csrfToken();
    const response = await fetch(`/api/v1/deliveries/${deliveryId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) },
      body: JSON.stringify({ status: "SENT", note: "Armada berangkat dari SPPG.", receiver_name: undefined }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      setNotice(payload?.error?.message ?? "Status keberangkatan gagal disimpan.");
      return;
    }
    setState((current) => ({ ...current, deliveryStatus: "sent" }));
    setNotice("Pengiriman dicatat berangkat dan tersimpan di backend.");
  }

  async function receiveDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!receiver.trim() || !proofFile) {
      setNotice("Nama penerima dan foto bukti BAST wajib diisi.");
      return;
    }
    if (!deliveryId) {
      setNotice("Pengiriman belum tersedia untuk konfirmasi penerimaan.");
      return;
    }
    const csrf = csrfToken();
    const form = new FormData();
    form.append("proof", proofFile);
    const proofResponse = await fetch(`/api/v1/deliveries/${deliveryId}/proof`, {
      method: "POST",
      headers: csrf ? { "x-csrf-token": csrf } : undefined,
      body: form,
    });
    const proofPayload = await proofResponse.json().catch(() => null);
    if (!proofResponse.ok) {
      setNotice(proofPayload?.error?.message ?? "Bukti BAST gagal diunggah.");
      return;
    }
    const response = await fetch(`/api/v1/deliveries/${deliveryId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) },
      body: JSON.stringify({ status: "RECEIVED", note: "Penerimaan dikonfirmasi sekolah.", receiver_name: receiver }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      setNotice(payload?.error?.message ?? "Penerimaan gagal dikonfirmasi.");
      return;
    }
    setState((current) => ({ ...current, deliveryStatus: "received", deliveryProof: true }));
    setNotice("Penerimaan dan bukti BAST tercatat di backend.");
  }

  function setActiveScreen(nextScreen: Screen) {
    window.location.assign(routePath(role, nextScreen));
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="wordmark" href={routePath(role, "overview")} aria-label="SIMBA MBG beranda">SIMBA MBG</a>
          <nav className="desktop-nav" aria-label="Navigasi utama">
            {navByRole[role].map((item) => (
              <a key={item.screen} className={`nav-link ${screen === item.screen ? "active" : ""}`} href={routePath(role, item.screen)}>
                <Icon>{item.icon}</Icon>{item.label}
              </a>
            ))}
          </nav>
          <div className="topbar-actions">
            {appMode === "demo" && <span className="demo-tag">DEMO</span>}
            {role === "PUBLIC" && screen !== "login" && <a className="topbar-login" href="/masuk">Masuk</a>}
            <button className="profile-button" onClick={() => setShowLogin((value) => !value)} aria-expanded={showLogin}>
              <span className="avatar">{currentRole.initials}</span>
              <span className="profile-name">{currentRole.name}</span>
              <span className="chevron">⌄</span>
            </button>
            <button className="mobile-menu-button" onClick={() => setMobileNavOpen((value) => !value)} aria-label="Buka navigasi" aria-expanded={mobileNavOpen}>☰</button>
          </div>
        </div>
        {showLogin && appMode === "demo" && (
          <div className="role-menu">
            <p className="eyebrow">MASUK SEBAGAI · MODE DEMO</p>
            {(Object.keys(roleDetails) as Role[]).filter((option) => option !== "PUBLIC").map((option) => (
              <button key={option} onClick={() => loginAs(option)} className="role-option">
                <span className="avatar small">{roleDetails[option].initials}</span>
                <span><strong>{roleDetails[option].label}</strong><small>{roleDetails[option].name}</small></span>
                {role === option && <span className="role-check">✓</span>}
              </button>
            ))}
            <button className="public-option" onClick={() => loginAs("PUBLIC")}>Lihat sebagai publik</button>
          </div>
        )}
        {mobileNavOpen && (
          <nav className="mobile-nav" aria-label="Navigasi seluler">
            {navByRole[role].map((item) => (
              <a key={item.screen} className={screen === item.screen ? "active" : ""} href={routePath(role, item.screen)}>
                <Icon>{item.icon}</Icon>{item.label}<span>›</span>
              </a>
            ))}
          </nav>
        )}
      </header>

      {screen !== "login" && <div className="context-bar">
        <div className="context-inner">
          <span>{role === "PUBLIC" ? "Kota Bukittinggi · Data agregat" : `${currentRole.label} · ${role === "HOMEROOM_TEACHER" ? "SMPN 1 Bukittinggi · Kelas 7A" : currentRole.name}`}</span>
          <span className="cutoff"><span className="cutoff-dot" /> Cut-off presensi hari ini · 08.30 WIB</span>
        </div>
      </div>}

      <main className="main-content">
        {screen === "login" ? (
          <LoginScreen onLogin={login} onPublic={() => window.location.assign("/")} />
        ) : screen === "notFound" ? (
          <NotFoundScreen onHome={() => window.location.assign("/")} />
        ) : (
          <>
        <div className="page-heading">
          <div>
            <p className="eyebrow">{role === "PUBLIC" ? "PORTAL TRANSPARANSI · KOTA BUKITTINGGI" : `${currentRole.label.toUpperCase()} · SIMBA MBG`}</p>
            <h1>{pageTitle(role, screen)}</h1>
            <p className="page-subtitle">{pageSubtitle(role, screen)}</p>
          </div>
          {role !== "PUBLIC" && appMode === "demo" && <button className="outline-button" onClick={() => setShowLogin(true)}><span>⇄</span> Ganti peran demo</button>}
        </div>

        {role === "PUBLIC" && screen === "overview" && <PublicOverview onLogin={() => window.location.assign("/masuk")} />}
        {role === "HOMEROOM_TEACHER" && screen === "overview" && (
          <TeacherOverview submitted={state.attendanceSubmitted} totals={attendanceTotals} onStart={() => setActiveScreen("attendance")} />
        )}
        {role === "HOMEROOM_TEACHER" && screen === "attendance" && (
          <AttendanceScreen
            classes={attendanceClasses}
            selectedClassId={selectedAttendanceClass}
            batch={attendanceBatch}
            photoUrl={attendancePhotoUrl}
            busy={attendanceBusy}
            submitted={attendanceBatch?.status === "VERIFIED" || state.attendanceSubmitted}
            totals={attendanceTotals}
            uploadName={uploadName}
            onClassChange={setSelectedAttendanceClass}
            onPhoto={handlePhoto}
            onSubmit={submitAttendance}
            onReview={reviewStudent}
          />
        )}
        {role === "HOMEROOM_TEACHER" && screen === "history" && <AttendanceHistory />}
        {role === "SPPG" && screen === "overview" && <SppgOverview totalTarget={totals.target} totalReal={totals.real} status={state.deliveryStatus} go={setActiveScreen} rows={portionRows} />}
        {role === "SPPG" && screen === "portions" && <PortionsScreen totalTarget={totals.target} totalReal={totals.real} rows={portionRows} date={operationDate} />}
        {role === "SPPG" && screen === "delivery" && (
          <DeliveryScreen
            status={state.deliveryStatus}
            courier={courier}
            vehicle={vehicle}
            receiver={receiver}
            proofName={proofName}
            onCourier={setCourier}
            onVehicle={setVehicle}
            onReceiver={setReceiver}
            onProof={(event) => {
              const file = event.target.files?.[0] ?? null;
              setProofFile(file);
              setProofName(file?.name ?? "");
            }}
            onSend={saveDelivery}
            onReceive={receiveDelivery}
            onReset={() => {
              setState((current) => ({ ...current, deliveryStatus: "ready", deliveryProof: false }));
              setNotice("Status pengiriman demo diatur ulang.");
            }}
          />
        )}
        {role === "SPPG" && screen === "order" && <OrderScreen />}
        {role === "SPPG" && screen === "history" && <DeliveryHistory status={state.deliveryStatus} />}
        {role === "SCHOOL" && screen === "overview" && <SchoolOverview go={setActiveScreen} />}
        {role === "SCHOOL" && screen === "students" && <StudentsScreen />}
        {role === "SCHOOL" && screen === "report" && <MonthlyReport />}
        {role === "SCHOOL" && screen === "delivery" && <SchoolDelivery status={state.deliveryStatus} />}
        {role === "BGN" && screen === "overview" && <BgnOverview />}
        {role === "BGN" && screen === "audit" && <AuditScreen />}
        {role === "BGN" && screen === "history" && <DesilRulesScreen />}
        {(role === "PUBLIC" && screen === "history") && <Methodology />}
          </>
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <span><strong>SIMBA MBG</strong> · {appMode === "demo" ? "Prototipe fungsional untuk data demo sintetis" : "Lingkungan operasional"}</span>
          <span>Privasi siswa dilindungi · Angka publik bersifat agregat</span>
        </div>
      </footer>
      {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Tutup notifikasi">×</button></div>}
    </div>
  );
}

function pageSubtitle(role: Role, screen: Screen) {
  if (role === "PUBLIC") return screen === "overview" ? "Pantau penyaluran Makan Bergizi Gratis secara terbuka dan aman." : "Cara data penyaluran dihitung dan ditampilkan.";
  if (screen === "attendance") return "Unggah foto kelas dan tinjau konfirmasi presensi sebelum cut-off.";
  if (screen === "delivery") return "Catat keberangkatan dan penerimaan dengan bukti serah terima.";
  if (role === "SPPG" && screen === "portions") return "Rekap porsi terverifikasi untuk produksi dan distribusi hari ini.";
  if (role === "SCHOOL" && screen === "students") return "Data penerima sintetis untuk demonstrasi sistem.";
  return "Informasi operasional berdasarkan data demo kanonik SIMBA MBG.";
}

function MetricCard({ label, value, detail, accent = false }: { label: string; value: string; detail: string; accent?: boolean }) {
  return <article className={`metric-card ${accent ? "metric-accent" : ""}`}><p>{label}</p><strong>{value}</strong><span>{detail}</span></article>;
}

type PublicStats = {
  attendance_date: string;
  school_count: number;
  target_portions: number;
  real_portions: number;
  delivery_percentage: number;
  cv_mode: string;
};

function formatDateShort(value: string): string {
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day} ${["JAN", "FEB", "MAR", "APR", "MEI", "JUN", "JUL", "AGU", "SEP", "OCT", "NOV", "DES"][Number(month) - 1] ?? month} ${year}`;
}

function PublicOverview({ onLogin }: { onLogin: () => void }) {
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/public/statistics")
      .then((response) => {
        if (!response.ok) throw new Error("Gagal memuat statistik.");
        return response.json();
      })
      .then((payload) => {
        if (!cancelled && payload?.data) setStats(payload.data as PublicStats);
      })
      .catch(() => {
        if (!cancelled) setError("Statistik publik belum dapat dimuat dari backend.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <>
        <section className="public-hero">
          <div className="public-copy"><h2>Memuat statistik publik...</h2></div>
          <div className="hero-aside" />
        </section>
        <section className="metrics-grid">
          {[0, 1, 2, 3].map((item) => (
            <MetricCard key={item} label="Tunggu..." value="—" detail="Mengambil data dari backend..." />
          ))}
        </section>
      </>
    );
  }

  if (error || !stats) {
    return (
      <section className="panel">
        <div className="panel-heading"><h2>Statistik publik</h2></div>
        <p>{error ?? "Statistik publik belum dapat dimuat."}</p>
        <button className="primary-button" onClick={() => {
          setLoading(true);
          setError(null);
          setStats(null);
        }}>Coba lagi</button>
      </section>
    );
  }

  const { attendance_date, target_portions, real_portions, delivery_percentage, school_count } = stats;
  const pct = delivery_percentage;

  return (
    <>
      <section className="public-hero">
        <div className="public-copy">
          <span className="status-label"><span className="status-dot" /> PEMBARUAN DATA · {formatDateShort(attendance_date)}</span>
          <h2>Setiap porsi,<br /><em>tercatat dengan jelas.</em></h2>
          <p>Informasi agregat penyaluran Makan Bergizi Gratis di Kota Bukittinggi. Data ini membantu masyarakat melihat jangkauan program tanpa membuka identitas siswa.</p>
          <div className="hero-actions"><a className="primary-button" href="#rekap">Lihat rekap penyaluran <span>↓</span></a><button className="text-button" onClick={onLogin}>Masuk ke sistem <span>→</span></button></div>
        </div>
        <div className="hero-aside">
          <span className="eyebrow">KOTA BUKITTINGGI</span>
          <strong>{pct.toFixed(2).replace(".", ",")}<span>%</span></strong>
          <p>tingkat realisasi porsi hari ini</p>
          <div className="hero-rule" />
          <div className="hero-aside-row"><span>Target harian</span><b>{formatNumber(target_portions)} porsi</b></div>
          <div className="hero-aside-row"><span>Realisasi terverifikasi</span><b>{formatNumber(real_portions)} porsi</b></div>
        </div>
      </section>
      <section className="metrics-grid" id="rekap">
        <MetricCard label="Porsi tersalurkan" value={formatNumber(real_portions)} detail={`dari ${formatNumber(target_portions)} target harian`} />
        <MetricCard label="Sekolah mengikuti" value={String(school_count)} detail="Berdasarkan presensi terverifikasi" />
        <MetricCard label="Realisasi hari ini" value={`${pct.toFixed(2).replace(".", ",")}%`} detail="Berdasarkan presensi terverifikasi" accent />
        <MetricCard label="Data demo" value="Sintetis" detail="Bukan laporan operasional resmi" />
      </section>
      <div className="public-note"><span className="note-icon">i</span><p><strong>Bagaimana data ini dihitung?</strong><br />Realisasi dihitung dari jumlah porsi siswa hadir yang sudah diverifikasi. Sekolah tanpa presensi terverifikasi tidak dihitung sebagai realisasi.</p><a href="/publik/metodologi">Pelajari metodologi <span>→</span></a></div>
    </>
  );
}

function TeacherOverview({ submitted, totals, onStart }: { submitted: boolean; totals: Record<AttendanceStatus, number>; onStart: () => void }) {
  return (
    <>
      <div className="deadline-banner"><div className="deadline-icon">◷</div><div><strong>Cut-off presensi pukul 08.30 WIB</strong><p>{submitted ? "Presensi kelas 7A sudah dikirim untuk hari ini." : "Kirim presensi sebelum batas waktu agar jumlah porsi dapat dihitung."}</p></div><span className={`pill ${submitted ? "success" : "warning"}`}>{submitted ? "TERKIRIM" : "MENUNGGU"}</span></div>
      <section className="teacher-grid">
        <article className="panel teacher-action">
          <div className="action-top"><span className="eyebrow">SMPN 1 BUKITTINGGI · KELAS 7A</span><span className="today-tag">24 NOV 2026</span></div>
          <h2>{submitted ? "Presensi kelas telah tercatat." : "Mulai presensi hari ini."}</h2>
          <p>{submitted ? `${totals.present} siswa tercatat hadir pada batch yang terverifikasi.` : "Unggah foto kelas, tinjau deteksi OpenCV, tautkan wajah ke siswa, lalu konfirmasi status presensi."}</p>
          <button className="primary-button" onClick={onStart}>{submitted ? "Lihat hasil presensi" : "Mulai presensi"} <span>→</span></button>
          <div className="action-divider" /><div className="class-summary"><div><span>Jumlah siswa</span><b>32</b></div><div><span>Kelas</span><b>7A</b></div><div><span>Wali kelas</span><b>Rahmawati</b></div></div>
        </article>
        <article className="panel attendance-summary">
          <div className="panel-heading compact"><div><p className="eyebrow">RINGKASAN HARI INI</p><h2>{submitted ? "Status akhir" : "Status presensi"}</h2></div><span className={`status-dot ${submitted ? "green" : "orange"}`} /></div>
          <div className="summary-number"><strong>{totals.present}</strong><span>/ 32</span><small>hadir</small></div>
          <div className="summary-list"><div><span><i className="legend present" />Hadir</span><b>{totals.present}</b></div><div><span><i className="legend sick" />Sakit</span><b>{totals.sick}</b></div><div><span><i className="legend excused" />Izin</span><b>{totals.excused}</b></div><div><span><i className="legend absent" />Alpa</span><b>{totals.absent}</b></div></div>
        </article>
      </section>
      <div className="inline-notice"><span>i</span><p>OpenCV hanya mendeteksi wajah, bukan identitas. Penautan dan keputusan hadir/absen wajib ditinjau wali kelas.</p></div>
      <section className="panel recent-panel"><div className="panel-heading"><div><p className="eyebrow">AKTIVITAS</p><h2>Aktivitas presensi terbaru</h2></div><button className="link-button" onClick={onStart}>Buka presensi <span>→</span></button></div><div className="activity-row"><span className="activity-mark">✓</span><div><strong>{submitted ? "Presensi kelas 7A dikirim" : "Kelas 7A · Data demo tersedia"}</strong><small>{submitted ? "Hari ini · 08.05 WIB" : "Hari ini · Belum dikirim"}</small></div><span className={`pill ${submitted ? "success" : "neutral"}`}>{submitted ? "TERVERIFIKASI" : "DRAF DEMO"}</span></div></section>
    </>
  );
}

function AttendanceScreen({
  classes,
  selectedClassId,
  batch,
  photoUrl,
  busy,
  submitted,
  totals,
  uploadName,
  onClassChange,
  onPhoto,
  onSubmit,
  onReview,
}: {
  classes: AttendanceClass[];
  selectedClassId: string;
  batch: AttendanceBatch | null;
  photoUrl: string;
  busy: boolean;
  submitted: boolean;
  totals: Record<AttendanceStatus, number>;
  uploadName: string;
  onClassChange: (id: string) => void;
  onPhoto: (event: ChangeEvent<HTMLInputElement>) => void;
  onSubmit: () => void;
  onReview: (
    studentId: string,
    status: Exclude<AttendanceApiStatus, "PENDING_REVIEW" | "UNKNOWN">,
    faceIndex: number | null,
    note: string,
  ) => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<Record<string, {
    status: ReviewDraftStatus;
    faceIndex: string;
    note: string;
  }>>({});
  const [savingStudentId, setSavingStudentId] = useState("");

  useEffect(() => {
    setDrafts({});
  }, [batch?.id]);

  const faces = batch?.detections?.faces ?? [];

  async function saveReview(record: AttendanceRecord) {
    const draft = drafts[record.student_id];
    const status = draft?.status || (
      record.status === "PENDING_REVIEW" || record.status === "UNKNOWN" ? "" : record.status
    );
    if (!status) return;
    const faceIndexValue = draft?.faceIndex ?? (record.face_index === null ? "" : String(record.face_index));
    const faceIndex = status === "PRESENT" && faceIndexValue ? Number(faceIndexValue) : null;
    setSavingStudentId(record.student_id);
    try {
      await onReview(
        record.student_id,
        status,
        faceIndex,
        draft?.note?.trim() || "Ditinjau manual oleh guru.",
      );
      setDrafts((current) => {
        const next = { ...current };
        delete next[record.student_id];
        return next;
      });
    } finally {
      setSavingStudentId("");
    }
  }

  return (
    <>
      <div className="inline-notice"><span>i</span><p><strong>Deteksi nyata, identitas manual:</strong> OpenCV hanya menemukan kotak wajah. Guru harus memilih wajah untuk siswa; siswa yang tidak terdeteksi tetap perlu ditinjau dan tidak otomatis dianggap absen. Foto tidak disimpan server, jadi unggah hanya foto yang penggunaannya diizinkan sekolah.</p></div>
      {!batch ? (
        <section className="panel upload-panel">
          <div className="upload-symbol">↑</div>
          <p className="eyebrow">LANGKAH 1 · UNGGAH FOTO</p>
          <h2>Pilih foto grup kelas</h2>
          {classes.length === 0 ? (
            <p>Tidak ada kelas wali yang tersedia. Masuk dengan akun wali kelas dan pastikan kelas sudah terdaftar.</p>
          ) : (
            <>
              <label htmlFor="attendance-class">Kelas</label>
              <select id="attendance-class" value={selectedClassId} onChange={(event) => onClassChange(event.target.value)} disabled={busy}>
                {classes.map((classRow) => <option key={classRow.id} value={classRow.id}>{classRow.name} · {classRow.student_count} siswa</option>)}
              </select>
              <p>Foto diproses untuk menghitung wajah dan menyimpan kotak deteksi. Identitas serta status presensi dikonfirmasi manual.</p>
              <label className="primary-button file-button">
                {busy ? "Memproses foto…" : "Pilih foto"}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} disabled={busy || !selectedClassId} />
              </label>
              <small>JPEG, PNG, atau WebP · Maksimal 10 MB · Foto tidak disimpan</small>
            </>
          )}
        </section>
      ) : (
        <section className="panel review-panel">
          <div className="panel-heading">
            <div><p className="eyebrow">LANGKAH 2 · REVIEW MANUAL</p><h2>{batch.class.name} · Tinjau presensi</h2></div>
            <span className={`pill ${submitted ? "success" : "warning"}`}>{submitted ? "TERVERIFIKASI" : "PERLU REVIEW"}</span>
          </div>
          <div className="review-summary">
            <div><b>{batch.total_faces_detected}</b><span>Wajah terdeteksi</span></div>
            <div><b>{batch.total_matched}</b><span>Ditautkan guru</span></div>
            <div><b>{batch.total_unidentified}</b><span>Belum ditautkan</span></div>
            <div className="review-file"><small>Foto diproses</small><span>{uploadName || "Tidak disimpan; hanya koordinat deteksi yang tersimpan."}</span></div>
          </div>
          {photoUrl && batch.detections && batch.detections.faces.length > 0 && (
            <div style={{ position: "relative", display: "inline-block", width: "min(100%, 800px)", margin: "16px 0" }}>
              <img src={photoUrl} alt="Pratinjau foto dengan hasil deteksi wajah" style={{ display: "block", width: "100%", height: "auto" }} />
              <svg
                viewBox={`0 0 ${batch.detections.image.width} ${batch.detections.image.height}`}
                preserveAspectRatio="none"
                aria-label="Kotak deteksi wajah"
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
              >
                {faces.map((face) => (
                  <g key={face.face_index}>
                    <rect x={face.x} y={face.y} width={face.width} height={face.height} fill="none" stroke="#16a34a" strokeWidth="3" />
                    <text x={face.x} y={Math.max(face.y - 5, 14)} fill="#fff" stroke="#111827" strokeWidth="0.5" fontSize="18">#{face.face_index}</text>
                  </g>
                ))}
              </svg>
            </div>
          )}
          {!photoUrl && <p className="panel-footnote">File foto tidak disimpan. Hasil deteksi tetap tersedia, tetapi pratinjau visual hanya ada pada perangkat yang mengunggah.</p>}
          {submitted && <div className="success-callout">✓ Batch presensi sudah difinalisasi dan tersimpan.</div>}
          <div className="review-list">
            {batch.records.map((record) => {
              const draft = drafts[record.student_id];
              const assignedElsewhere = new Set(
                batch.records
                  .filter((other) => other.student_id !== record.student_id && other.face_index !== null)
                  .flatMap((other) => other.face_index === null ? [] : [other.face_index]),
              );
              const defaultStatus: ReviewDraftStatus =
                record.status === "PENDING_REVIEW" || record.status === "UNKNOWN" ? "" : record.status;
              const status = draft?.status ?? defaultStatus;
              const faceValue = draft?.faceIndex ?? (record.face_index === null ? "" : String(record.face_index));
              const eligible = record.eligibility.eligible;
              return (
                <div className="review-student" key={record.student_id}>
                  <span className="student-avatar">{record.nisn.slice(-2)}</span>
                  <div className="student-name">
                    <strong>{record.full_name}</strong>
                    <small>{record.nisn} · <span className={`pill ${eligible ? "success" : "neutral"}`}>{eligible ? "ELIGIBLE" : "TIDAK ELIGIBLE"}</span></small>
                    <small>Status tersimpan: {record.status}</small>
                  </div>
                  <div className="attendance-review-controls">
                    <select
                      aria-label={`Status presensi ${record.full_name}`}
                      value={status}
                      disabled={submitted || savingStudentId === record.student_id}
                      onChange={(event) => setDrafts((current) => ({
                        ...current,
                        [record.student_id]: {
                          status: event.target.value as typeof status,
                          faceIndex: event.target.value === "PRESENT" ? faceValue : "",
                          note: draft?.note ?? "",
                        },
                      }))}
                    >
                      <option value="">Pilih status review</option>
                      <option value="PRESENT">Hadir</option>
                      <option value="SICK">Sakit</option>
                      <option value="EXCUSED">Izin</option>
                      <option value="ABSENT">Alpa (konfirmasi guru)</option>
                    </select>
                    <select
                      aria-label={`Wajah terdeteksi untuk ${record.full_name}`}
                      value={faceValue}
                      disabled={submitted || status !== "PRESENT" || savingStudentId === record.student_id}
                      onChange={(event) => setDrafts((current) => ({
                        ...current,
                        [record.student_id]: {
                          status,
                          faceIndex: event.target.value,
                          note: draft?.note ?? "",
                        },
                      }))}
                    >
                      <option value="">Tidak ditautkan / hadir manual</option>
                      {faces
                        .filter((face) => !assignedElsewhere.has(face.face_index))
                        .map((face) => <option key={face.face_index} value={face.face_index}>Wajah #{face.face_index} · {Math.round(face.confidence * 100)}%</option>)}
                    </select>
                    <input
                      aria-label={`Catatan tinjauan ${record.full_name}`}
                      value={draft?.note ?? ""}
                      disabled={submitted || savingStudentId === record.student_id}
                      onChange={(event) => setDrafts((current) => ({
                        ...current,
                        [record.student_id]: {
                          status,
                          faceIndex: faceValue,
                          note: event.target.value,
                        },
                      }))}
                      placeholder="Catatan guru (wajib untuk absen)"
                      maxLength={80}
                    />
                    <button
                      className="outline-button"
                      disabled={submitted || !status || savingStudentId === record.student_id}
                      onClick={() => void saveReview(record)}
                    >
                      {savingStudentId === record.student_id ? "Menyimpan…" : "Simpan tinjauan"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="review-footer">
            <span>{totals.pending > 0 ? `${totals.pending} status belum ditinjau` : "Semua status sudah ditinjau"}</span>
            <button className="primary-button" onClick={onSubmit} disabled={totals.pending > 0 || submitted}>
              {submitted ? "Presensi terverifikasi ✓" : "Finalisasi presensi"} <span>→</span>
            </button>
          </div>
        </section>
      )}
    </>
  );
}

function SppgOverview({ totalTarget, totalReal, status, go, rows }: { totalTarget: number; totalReal: number; status: DemoState["deliveryStatus"]; go: (screen: Screen) => void; rows: PortionRow[] }) {
  const realization = totalTarget ? `${((totalReal / totalTarget) * 100).toFixed(2).replace(".", ",")}%` : "0%";
  return <><div className="deadline-banner"><div className="deadline-icon">▦</div><div><strong>Notifikasi porsi riil tersedia</strong><p>{rows.length} sekolah mitra · Perhitungan berdasarkan presensi terverifikasi.</p></div><span className="pill success">DATA API</span></div><section className="metrics-grid"><MetricCard label="Porsi riil hari ini" value={formatNumber(totalReal)} detail={`${rows.length} sekolah terverifikasi`} accent /><MetricCard label="Target porsi" value={formatNumber(totalTarget)} detail="Kuota harian sekolah mitra" /><MetricCard label="Realisasi" value={realization} detail={`${formatNumber(Math.max(totalTarget - totalReal, 0))} porsi di bawah target`} /><MetricCard label="Pengiriman SMPN 1" value={deliveryLabel(status)} detail={status === "received" ? "Bukti BAST tersimpan" : status === "sent" ? "Dalam perjalanan" : "Siap dikonfirmasi"} /></section><section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">SPPG-BKT-01 · {rows[0]?.attendance_date ?? "Tanggal belum tersedia"}</p><h2>Ringkasan porsi per sekolah</h2></div><button className="link-button" onClick={() => go("portions")}>Semua porsi <span>→</span></button></div><SchoolTable compact rows={rows} /><div className="panel-bottom-actions"><button className="outline-button" onClick={() => go("order")}>Lihat lembar order</button><button className="primary-button" onClick={() => go("delivery")}>Kelola pengiriman <span>→</span></button></div></section></>;
}

function SchoolTable({ compact = false, rows: liveRows = [] }: { compact?: boolean; rows?: PortionRow[] }) {
  if (liveRows.length) {
    const visible = compact ? liveRows.slice(0, 5) : liveRows;
    return <div className="table-scroll"><table><thead><tr><th>Sekolah</th><th>Target</th><th>Hadir / porsi riil</th><th>Selisih</th><th>Status presensi</th></tr></thead><tbody>{visible.map((row) => <tr key={row.school.id}><td><strong>{row.school.name}</strong><small className="table-sub">{row.school.code}</small></td><td>{formatNumber(row.target_portions)}</td><td><strong>{formatNumber(row.real_portions)}</strong></td><td><span className="variance">−{formatNumber(row.target_portions - row.real_portions)}</span></td><td><span className="pill success">Terverifikasi</span></td></tr>)}</tbody></table></div>;
  }
  const rows = compact ? schools.slice(0, 5) : schools;
  return <div className="table-scroll"><table><thead><tr><th>Sekolah</th><th>Target</th><th>Hadir / porsi riil</th><th>Selisih</th><th>Status presensi</th></tr></thead><tbody>{rows.map((school) => <tr key={school.name}><td><strong>{school.name}</strong><small className="table-sub">{school.name === "SMPN 1 Bukittinggi" ? "SKL-BKT-001" : "Sekolah mitra SPPG-BKT-01"}</small></td><td>{formatNumber(school.target)}</td><td><strong>{formatNumber(school.real)}</strong></td><td><span className="variance">−{formatNumber(school.target - school.real)}</span></td><td><span className="pill success">{school.status}</span></td></tr>)}</tbody></table></div>;
}

function PortionsScreen({ totalTarget, totalReal, rows, date }: { totalTarget: number; totalReal: number; rows: PortionRow[]; date: string }) {
  const buffer = rows.reduce((sum, row) => sum + row.buffer_portions, 0);
  return <><section className="metrics-grid"><MetricCard label="Porsi riil terverifikasi" value={formatNumber(totalReal)} detail="Jumlah kehadiran terverifikasi" accent /><MetricCard label="Target SPPG" value={formatNumber(totalTarget)} detail={`Kuota ${rows.length} sekolah mitra`} /><MetricCard label="Buffer" value={formatNumber(buffer)} detail="Buffer tersimpan terpisah" /><MetricCard label="Selisih target" value={`−${formatNumber(totalTarget - totalReal)}`} detail="Target dikurangi realisasi" /></section><section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">RINCIAN DISTRIBUSI</p><h2>Porsi per sekolah</h2></div><span className="data-badge">{date || "Tanggal belum tersedia"} · Asia/Jakarta</span></div><SchoolTable rows={rows} /><p className="panel-footnote">Porsi riil hanya menghitung siswa hadir terverifikasi. Buffer dihitung terpisah dari porsi riil.</p></section></>;
}

function DeliveryScreen({ status, courier, vehicle, receiver, proofName, onCourier, onVehicle, onReceiver, onProof, onSend, onReceive, onReset }: {
  status: DemoState["deliveryStatus"]; courier: string; vehicle: string; receiver: string; proofName: string;
  onCourier: (value: string) => void; onVehicle: (value: string) => void; onReceiver: (value: string) => void;
  onProof: (event: ChangeEvent<HTMLInputElement>) => void; onSend: (event: FormEvent<HTMLFormElement>) => void; onReceive: (event: FormEvent<HTMLFormElement>) => void; onReset: () => void;
}) {
  return <div className="delivery-layout"><section className="panel delivery-card"><div className="panel-heading"><div><p className="eyebrow">DLV-BKT-20261124-001</p><h2>SMPN 1 Bukittinggi</h2></div><span className={`pill ${status === "received" ? "success" : status === "sent" ? "warning" : "neutral"}`}>{deliveryLabel(status)}</span></div><div className="delivery-amount"><strong>222</strong><span>porsi</span><small>24 November 2026 · target 240 porsi</small></div><div className="timeline"><div className={`timeline-step done`}><i>✓</i><div><strong>Order siap</strong><small>24 Nov · 08.30 WIB</small></div></div><div className={`timeline-step ${status !== "ready" ? "done" : ""}`}><i>{status !== "ready" ? "✓" : "2"}</i><div><strong>Pengiriman berangkat</strong><small>{status !== "ready" ? "24 Nov · 09.45 WIB" : "Menunggu konfirmasi SPPG"}</small></div></div><div className={`timeline-step ${status === "received" ? "done" : ""}`}><i>{status === "received" ? "✓" : "3"}</i><div><strong>Diterima sekolah</strong><small>{status === "received" ? "24 Nov · 10.18 WIB" : "Menunggu bukti BAST"}</small></div></div></div>{status === "received" && <div className="success-callout">✓ Pengiriman diterima. Foto bukti: {proofName || "bast-demo.jpg"} · Audit: AUD-BKT-24-001</div>}</section>
    <section className="panel delivery-form-panel"><p className="eyebrow">FORMULIR DEMO</p><h2>{status === "ready" ? "Catat keberangkatan" : status === "sent" ? "Konfirmasi penerimaan" : "Pengiriman selesai"}</h2><p className="form-description">Data hanya tersimpan di penyimpanan lokal browser ini.</p>
      {status === "ready" && <form onSubmit={onSend} className="form-stack"><label>Nama kurir<input required value={courier} onChange={(event) => onCourier(event.target.value)} placeholder="Contoh: Andi Saputra" /></label><label>Nomor kendaraan<input required value={vehicle} onChange={(event) => onVehicle(event.target.value)} placeholder="BA 1234 XX" /></label><div className="field-note">Waktu berangkat demo: 09.45 WIB · Jumlah: 222 porsi</div><button className="primary-button" type="submit">Catat berangkat <span>→</span></button></form>}
      {status === "sent" && <form onSubmit={onReceive} className="form-stack"><label>Nama penerima sekolah<input required value={receiver} onChange={(event) => onReceiver(event.target.value)} placeholder="Nama penerima" /></label><label>Foto bukti BAST<span className="file-input-wrap"><input required type="file" accept="image/*" onChange={onProof} />{proofName ? `✓ ${proofName}` : "Pilih foto bukti"}</span></label><div className="field-note">Pengiriman diterima wajib menyertakan bukti serah terima.</div><button className="primary-button" type="submit">Konfirmasi diterima <span>→</span></button></form>}
      {status === "received" && <><div className="received-box"><span>✓</span><strong>Pengiriman telah diterima</strong><p>Jumlah sesuai · BAST telah dicatat untuk demo.</p></div><button className="outline-button" onClick={onReset}>Ulangi simulasi</button></>}
    </section>
  </div>;
}

function OrderScreen() {
  return <section className="panel order-panel"><div className="order-top"><div><span className="eyebrow">SIMBA MBG · SPPG-BKT-01</span><h2>Lembar Order Produksi</h2><p>24 November 2026 · Kota Bukittinggi</p></div><button className="outline-button no-print" onClick={() => window.print()}>Cetak lembar <span>⤓</span></button></div><div className="order-summary"><div><span>Target porsi</span><b>1.420</b></div><div><span>Porsi riil</span><b>1.284</b></div><div><span>Buffer</span><b>0</b></div><div><span>Total produksi</span><b>1.284</b></div></div><SchoolTable /><div className="signature-row"><div>Disiapkan oleh SPPG<div className="signature-line" /></div><div>Diperiksa<div className="signature-line" /></div><div>Diterima sekolah<div className="signature-line" /></div></div><p className="panel-footnote">Lembar order demo · Porsi produksi mengikuti realisasi terverifikasi. Angka ini merupakan data sintetis.</p></section>;
}

function DeliveryHistory({ status }: { status: DemoState["deliveryStatus"] }) {
  return <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">SPPG-BKT-01</p><h2>Riwayat pengiriman</h2></div><span className="data-badge">November 2026</span></div><div className="table-scroll"><table><thead><tr><th>Kode pengiriman</th><th>Sekolah</th><th>Tanggal</th><th>Porsi</th><th>Status</th></tr></thead><tbody><tr><td><strong>DLV-BKT-20261124-001</strong></td><td>SMPN 1 Bukittinggi</td><td>24 Nov 2026</td><td>222</td><td><span className={`pill ${status === "received" ? "success" : status === "sent" ? "warning" : "neutral"}`}>{deliveryLabel(status)}</span></td></tr>{schools.slice(1, 4).map((school, index) => <tr key={school.name}><td>DLV-BKT-202611{23 - index}-00{index + 2}</td><td>{school.name}</td><td>{23 - index} Nov 2026</td><td>{school.real}</td><td><span className="pill success">Diterima</span></td></tr>)}</tbody></table></div></section>;
}

function AttendanceHistory() {
  type HistoryBatch = {
    id: string;
    code: string;
    status: string;
    attendance_date: string;
    class: { name: string };
    cv_mode: string;
    totals: { present: number; sick: number; excused: number; absent: number; pending: number };
  };
  const [batches, setBatches] = useState<HistoryBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/v1/attendance/batches?take=50")
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message ?? "Riwayat presensi tidak dapat dimuat.");
        if (!Array.isArray(payload?.data)) throw new Error("Respons riwayat presensi tidak valid.");
        return payload.data as HistoryBatch[];
      })
      .then((items) => {
        if (active) setBatches(items);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Riwayat presensi tidak dapat dimuat.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  function statusLabel(status: string, pending: number) {
    if (status === "VERIFIED") return "Terverifikasi";
    if (status === "NEEDS_REVIEW") return `${pending} perlu review`;
    if (status === "PROCESSING") return "Sedang diproses";
    if (status === "QUEUED") return "Dalam antrean";
    if (status === "FAILED") return "Gagal";
    return "Digantikan";
  }

  return <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">RIWAYAT WALI KELAS</p><h2>Riwayat presensi</h2></div><span className="data-badge">Data tersimpan</span></div>{error ? <p role="alert" className="panel-footnote">{error}</p> : <div className="table-scroll"><table><thead><tr><th>Tanggal</th><th>Kelas</th><th>Hadir</th><th>Sakit</th><th>Izin</th><th>Alpa</th><th>Status</th><th>Deteksi</th></tr></thead><tbody>{loading ? <tr><td colSpan={8}>Memuat riwayat presensi…</td></tr> : batches.length ? batches.map((batch) => <tr key={batch.id}><td><strong>{new Date(`${batch.attendance_date}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}</strong></td><td>{batch.class.name}</td><td>{batch.totals.present}</td><td>{batch.totals.sick}</td><td>{batch.totals.excused}</td><td>{batch.totals.absent}</td><td><span className={`pill ${batch.status === "VERIFIED" ? "success" : batch.status === "NEEDS_REVIEW" ? "warning" : "neutral"}`}>{statusLabel(batch.status, batch.totals.pending)}</span></td><td>{batch.cv_mode === "real_detection" ? "OpenCV" : "Simulasi"}</td></tr>) : <tr><td colSpan={8}>Belum ada presensi tersimpan.</td></tr>}</tbody></table></div>}<p className="panel-footnote">Siswa yang belum ditinjau tidak dihitung sebagai alpa. Data individual hanya tersedia bagi wali kelas yang berwenang.</p></section>;
}

function SchoolOverview({ go }: { go: (screen: Screen) => void }) {
  return <><section className="school-welcome"><div><span className="eyebrow">SMPN 1 BUKITTINGGI · SKL-BKT-001</span><h2>Selamat pagi, Sekolah.</h2><p>Pantau penerima, kehadiran, dan rekonsiliasi penyaluran.</p></div><span className="data-badge">DATA DEMO</span></section><section className="metrics-grid"><MetricCard label="Siswa terdaftar" value="240" detail="32 siswa pada kelas 7A" /><MetricCard label="Hadir hari ini" value="222" detail="92,50% dari target sekolah" accent /><MetricCard label="Porsi diterima" value="222" detail="Varians 0 porsi" /><MetricCard label="Enrollment wajah" value="28 / 32" detail="Fitur foto tidak diaktifkan di demo" /></section><section className="panel recent-panel"><div className="panel-heading"><div><p className="eyebrow">AKSES CEPAT</p><h2>Data dan laporan sekolah</h2></div></div><div className="quick-links"><button onClick={() => go("students")}><span>♧</span><strong>Data siswa</strong><small>Lihat daftar penerima</small><b>→</b></button><button onClick={() => go("report")}><span>▤</span><strong>Laporan bulanan</strong><small>Rekap kehadiran & distribusi</small><b>→</b></button><button onClick={() => go("delivery")}><span>⇢</span><strong>Pengiriman</strong><small>Rekonsiliasi dan BAST</small><b>→</b></button></div></section></>;
}

function StudentsScreen() {
  return <section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">SMPN 1 BUKITTINGGI · TAHUN AJARAN 2026/2027</p><h2>Data penerima MBG</h2></div><span className="data-badge">240 siswa · sintetis</span></div><div className="toolbar"><input aria-label="Cari siswa demo" placeholder="Cari berdasarkan nama atau NISN demo..." /><button className="outline-button" onClick={() => window.alert("Impor CSV belum tersedia pada prototipe demo.")}>Impor CSV</button></div><div className="table-scroll"><table><thead><tr><th>Nama siswa</th><th>NISN demo</th><th>Kelas</th><th>Desil</th><th>Kelayakan</th><th>Enrollment</th></tr></thead><tbody>{Array.from({ length: 10 }, (_, index) => <tr key={index}><td><strong>Siswa Demo {String(index + 1).padStart(2, "0")}</strong></td><td>00000000{String(index + 1).padStart(2, "0")}</td><td>7A</td><td>{(index % 4) + 1}</td><td><span className="pill success">Layak</span></td><td><span className={`pill ${index < 8 ? "success" : "neutral"}`}>{index < 8 ? "Terdaftar" : "Belum"}</span></td></tr>)}</tbody></table></div><p className="panel-footnote">Menampilkan 10 dari 240 siswa sintetis. Identitas dan NISN pada layar ini sepenuhnya data demo.</p></section>;
}

function MonthlyReport() {
  return <><section className="metrics-grid"><MetricCard label="Kehadiran bulanan" value="92,50%" detail="Rata-rata presensi terverifikasi" accent /><MetricCard label="Porsi diterima" value="4.884" detail="Akumulasi 24 hari layanan" /><MetricCard label="Target bulan ini" value="5.280" detail="240 porsi × 22 hari" /><MetricCard label="Varians pengiriman" value="396" detail="Selisih target dan realisasi" /></section><section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">NOVEMBER 2026</p><h2>Rekapitulasi penyaluran</h2></div><button className="outline-button no-print" onClick={() => window.print()}>Cetak laporan</button></div><div className="report-chart" aria-label="Tren kehadiran per minggu">{[82, 91, 87, 95, 89, 93, 90, 97, 88, 92, 96, 91, 86, 94, 98, 89, 93, 95, 87, 96, 92, 97].map((height, index) => <div key={index} className="chart-column"><span style={{ height: `${height}%` }} /><small>{index + 1}</small></div>)}</div><div className="chart-legend"><span><i className="legend present" />Persentase kehadiran harian</span><span>Rata-rata · 92,50%</span></div></section></>;
}

function SchoolDelivery({ status }: { status: DemoState["deliveryStatus"] }) {
  return <section className="panel delivery-card"><div className="panel-heading"><div><p className="eyebrow">REKONSILIASI PENERIMAAN</p><h2>Pengiriman SMPN 1 Bukittinggi</h2></div><span className={`pill ${status === "received" ? "success" : status === "sent" ? "warning" : "neutral"}`}>{deliveryLabel(status)}</span></div><div className="reconcile-grid"><div><span>Porsi riil</span><strong>222</strong></div><div><span>Porsi diterima</span><strong>{status === "received" ? "222" : "—"}</strong></div><div><span>Selisih</span><strong>{status === "received" ? "0" : "—"}</strong></div></div><p className="panel-footnote">{status === "received" ? "BAST tercatat pada browser demo. Bukti tidak dikirim ke server." : "SPPG belum menyelesaikan konfirmasi penerimaan pada sesi demo."}</p></section>;
}

function BgnOverview() {
  return <><section className="school-welcome"><div><span className="eyebrow">PANEL PEMERINTAH BGN · NASIONAL</span><h2>Ringkasan program MBG</h2><p>Angka teragregasi untuk pemantauan pelaksanaan nasional.</p></div><span className="data-badge">DATA DEMO</span></section><section className="metrics-grid"><MetricCard label="Penerima eligible" value="2.481.300" detail="Siswa dari seluruh wilayah demo" /><MetricCard label="Porsi riil" value="2.203.950" detail="88,82% dari target nasional" accent /><MetricCard label="Efisiensi porsi" value="11,18%" detail="Selisih target dan realisasi" /><MetricCard label="Sekolah aktif" value="142" detail="Cakupan kota demo" /></section><section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">PEMANTAUAN WILAYAH</p><h2>Realisasi program</h2></div><span className="data-badge">Per 24 Nov 2026</span></div><div className="table-scroll"><table><thead><tr><th>Wilayah</th><th>Target</th><th>Realisasi</th><th>Capaian</th><th>Kualitas data</th></tr></thead><tbody><tr><td><strong>Kota Bukittinggi</strong></td><td>34.200</td><td>30.438</td><td>89,00%</td><td><span className="pill success">Terverifikasi</span></td></tr><tr><td><strong>Nasional · data demo</strong></td><td>2.481.300</td><td>2.203.950</td><td>88,82%</td><td><span className="pill warning">Agregat sintetis</span></td></tr></tbody></table></div></section></>;
}

function AuditScreen() {
  type AuditRow = { id: string; actor: { fullName: string; role: string } | null; action: string; entity_type: string; entity_id: string; created_at: string };
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/v1/audit-logs?take=100", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message ?? "Log audit tidak dapat dimuat.");
        return Array.isArray(payload?.data) ? payload.data as AuditRow[] : [];
      })
      .then((rows) => { if (active) setLogs(rows); })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Log audit tidak dapat dimuat."); });
    return () => { active = false; };
  }, []);
  return <><div className="inline-notice"><span>i</span><p>Akses audit terbatas pada peran BGN. Tidak ada identitas siswa atau data biometrik yang ditampilkan.</p></div><section className="panel table-panel"><div className="panel-heading"><div><p className="eyebrow">LOG AKTIVITAS OPERASIONAL</p><h2>Jejak audit nasional</h2></div><span className="data-badge">{logs.length} kejadian</span></div>{error ? <p role="alert" className="panel-footnote">{error}</p> : <div className="table-scroll"><table><thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Entitas</th><th>Hasil</th></tr></thead><tbody>{logs.map((log) => <tr key={log.id}><td>{new Date(log.created_at).toLocaleString("id-ID")}</td><td>{log.actor?.fullName ?? "Sistem"}</td><td>{log.action}</td><td>{log.entity_type} · {log.entity_id.slice(0, 8)}</td><td><span className="pill success">Tercatat</span></td></tr>)}</tbody></table></div>}</section></>;
}

function DesilRulesScreen() {
  return (
    <>
      <div className="deadline-banner">
        <div className="deadline-icon">≡</div>
        <div><strong>Aturan aktif: cakupan Desil 1–4</strong><p>Periode demo 2026 · Terakhir diperbarui 1 Nov 2026</p></div>
        <span className="pill success">AKTIF</span>
      </div>
      <section className="panel table-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">KEBIJAKAN KELAYAKAN</p><h2>Cakupan desil penerima MBG</h2></div>
          <span className="data-badge">222 siswa eligible · data demo</span>
        </div>
        <div className="table-scroll"><table><thead><tr><th>Desil</th><th>Status penerima</th><th>Ketentuan</th></tr></thead><tbody>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((desil) => <tr key={desil}><td><strong>Desil {desil}</strong></td><td><span className={`pill ${desil <= 4 ? "success" : "neutral"}`}>{desil <= 4 ? "Termasuk" : "Tidak termasuk"}</span></td><td>{desil <= 4 ? "Cakupan aturan aktif 2026" : "Di luar cakupan aturan aktif"}</td></tr>)}
        </tbody></table></div>
        <p className="panel-footnote">Aturan aktif versi 2026.1 (desil 1-4). Evaluasi per siswa tersedia lewat API kelayakan; perubahan aturan dari UI belum tersedia.</p>
      </section>
    </>
  );
}

function Methodology() {
  return <section className="panel methodology"><span className="eyebrow">METODOLOGI & PRIVASI</span><h2>Angka agregat, transparansi yang bertanggung jawab.</h2><p>Dasbor publik menampilkan angka penyaluran tingkat kota dan kecamatan. Data pribadi siswa—termasuk nama, NISN, NIK, foto, dan template biometrik—tidak ditampilkan.</p><div className="method-cards"><article><b>01</b><strong>Target porsi</strong><span>Kuota siswa yang tercatat untuk tanggal layanan.</span></article><article><b>02</b><strong>Realisasi</strong><span>Jumlah kehadiran yang telah diverifikasi.</span></article><article><b>03</b><strong>Kualitas data</strong><span>Presensi yang belum dikirim tidak dihitung sebagai realisasi.</span></article></div><p className="panel-footnote">Semua angka pada prototipe adalah data sintetis untuk demonstrasi dan bukan laporan operasional resmi.</p></section>;
}

function deliveryLabel(status: DemoState["deliveryStatus"]) {
  return status === "received" ? "Diterima" : status === "sent" ? "Dikirim" : "Siap dikirim";
}
