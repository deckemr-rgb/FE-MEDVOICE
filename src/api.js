// Tidak ada API key/rahasia di sini. Token login hanya di sessionStorage tab ini (lihat restoreSession).
import { reactive } from "vue";

// hospital: ID rumah sakit tempat pengelola platform (superadmin) sedang bekerja. Superadmin selalu bekerja di dalam
// sebuah rumah sakit (dipilih di sidebar) sehingga semua menu tersedia; null hanya bila belum ada rumah sakit.
export const auth = reactive({ token: null, me: null, embed: false, hospital: null });

export class ApiError extends Error {
  // code: kode error backend (mis. AUTH_INVALID_CREDENTIALS); detail: pesan backend (sudah bahasa Indonesia).
  constructor(status, detail, code) { super(detail || String(status)); this.status = status; this.detail = detail; this.code = code; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
// Kata sandi sementara belum diganti: server menolak semua fitur selain profil, ganti kata sandi, dan logout.
let onMustChange = () => {};
export const setMustChangeHandler = (fn) => { onMustChange = fn; };

// platform: true = kirim tanpa konteks rumah sakit (untuk data milik platform: daftar RS, akun superadmin).
export async function api(path, { method = "GET", json, body, signal, platform = false } = {}) {
  const headers = {};
  if (auth.token) headers.Authorization = "Bearer " + auth.token;
  // Pengelola platform bekerja DI DALAM sebuah RS: server memperlakukan request sebagai pengelola penuh RS itu.
  if (auth.token && auth.hospital && !platform) headers["X-MedVoice-Hospital"] = auth.hospital;
  if (json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }
  const r = await fetch("/v1" + path, { method, headers, body, signal });
  let data = null;
  try { data = await r.json(); } catch { /* badan kosong */ }
  if (!r.ok) {
    if (r.status === 401 && auth.token) onUnauthorized();
    if (r.status === 403 && data?.error?.code === "AUTH_PASSWORD_CHANGE_REQUIRED" && auth.me) { auth.me.must_change_password = true; onMustChange(); }
    // Backend (medvoice-server) membalas { error: { code, message } }; bentuk lama { detail } tetap diterima.
    const e = data && data.error && typeof data.error === "object" ? data.error : null;
    const detail = e ? e.message : data && typeof data.detail === "string" ? data.detail : r.statusText;
    throw new ApiError(r.status, detail, e ? e.code : undefined);
  }
  // Backend membungkus respons sukses dalam { data, meta? }; buka amplopnya agar pemanggil menerima isinya langsung.
  if (data && typeof data === "object" && "data" in data && !("access_token" in data)) {
    return data.meta && data.data && typeof data.data === "object" && !Array.isArray(data.data) ? { ...data.data, meta: data.meta } : data.data;
  }
  return data;
}

// Token disimpan di sessionStorage (hanya tab ini, hilang saat tab ditutup) supaya muat ulang halaman tidak memaksa login ulang.
const KEY = "medvoice.token", HKEY = "medvoice.hospital";
const store = (t) => { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch { /* penyimpanan diblokir */ } };
const storeHospital = (h) => { try { h ? sessionStorage.setItem(HKEY, h) : sessionStorage.removeItem(HKEY); } catch { /* penyimpanan diblokir */ } };

// setHospital: pengelola platform memilih rumah sakit tempat ia bekerja. Profil dimuat ulang karena izin efektifnya
// mengikuti RS itu (ia memegang seluruh izin rumah sakit di sana). Gagal = pilihan dibatalkan.
export async function setHospital(id) {
  const prev = auth.hospital;
  auth.hospital = id || null;
  try { auth.me = await api("/me"); storeHospital(auth.hospital); }
  catch (e) { auth.hospital = prev; throw e; }
}

// enterDefaultHospital: superadmin yang belum memilih rumah sakit langsung masuk ke rumah sakit pertama (yang aktif
// lebih dulu), supaya semua menu langsung tersedia seperti admin di SIMRS. Tanpa rumah sakit sama sekali: tetap di platform.
export async function enterDefaultHospital() {
  if (!can("hospital:manage") || auth.hospital || auth.embed) return;
  try {
    const list = (await api("/platform/hospitals", { platform: true })).items || [];
    const pick = list.find((h) => h.active) || list[0];
    if (pick) await setHospital(pick.id);
  } catch { /* daftar RS gagal dimuat: menu platform tetap bisa dipakai */ }
}

export async function restoreSession() {
  let t = null;
  try { t = sessionStorage.getItem(KEY); } catch { /* diblokir */ }
  if (!t) return;
  auth.token = t;
  try { auth.hospital = sessionStorage.getItem(HKEY) || null; } catch { /* diblokir */ }
  await ensureMe();
  // Konteks RS tersimpan tetapi sudah tidak sah (RS dihapus, bukan lagi pengelola platform): kembali ke platform.
  if (auth.token && !auth.me && auth.hospital) { auth.hospital = null; storeHospital(null); await ensureMe(); }
  await enterDefaultHospital();
}

// ensureMe memuat profil bila belum ada. Hanya 401 (token ditolak) yang mengakhiri sesi; gangguan sementara
// (terlalu banyak permintaan, jaringan) membiarkan token dan dicoba lagi pada navigasi berikutnya.
export async function ensureMe() {
  if (!auth.token || auth.me) return;
  try { auth.me = await api("/me"); } catch (e) { if (e instanceof ApiError && e.status === 401) logout(); }
}

export async function login(username, password) {
  const d = await api("/auth/login", { method: "POST", json: { username, password } });
  auth.token = d.access_token;
  store(auth.token);
  auth.me = await api("/me");
  if (!auth.me.must_change_password) await enterDefaultHospital();
}

// Kata sandi sementara (dari admin/reset) wajib diganti dulu; router menahan pengguna di halaman ganti kata sandi.
export const mustChangePassword = () => !!auth.me?.must_change_password;
// Hak akses: server memeriksa IZIN (mis. "soap:approve") di tiap endpoint; /me mengembalikan izin efektif pengguna dan
// UI menampilkan menu/tombol menurut daftar itu. Nama peran tidak pernah dipakai untuk memutuskan akses.
export const can = (perm) => !!auth.me?.permissions?.includes(perm);
export const isSuperadmin = () => can("hospital:manage");                          // pengelola platform
// Halaman bagian admin yang boleh dibuka pengguna ini, urut tampil di menu. `page` = segmen /admin/<page>.
// Setiap menu punya izinnya sendiri (seperti di SIMRS); superadmin memegang semuanya di rumah sakit yang ia pilih.
export const adminPages = () => [
  { page: "pengguna", label: "Pengguna", show: can("user:manage") },
  { page: "peran", label: "Role & Izin", show: can("role:manage") },
  { page: "antrean", label: "Antrean & Unit", show: can("visit:manage") },
  { page: "integrasi", label: "Integrasi SIMRS", show: can("integration:manage") },
  { page: "pengaturan", label: "Pengaturan", show: can("settings:manage") },
  { page: "audit", label: "Log Audit", show: can("audit:read") },
  { page: "rumah-sakit", label: "Rumah Sakit", show: can("hospital:manage") },
  { page: "sistem", label: "Status Sistem", show: can("system:read") },
].filter((x) => x.show);
export const canAdmin = () => adminPages().length > 0;
export const homePath = () => (can("queue:view") ? "/queue" : canAdmin() ? "/admin/" + adminPages()[0].page : "/profil");
// Label izin untuk tampilan (profil). Sumber resminya tabel account.permission di server; ini hanya teks UI.
export const PERM_LABEL = {
  "queue:view": "Melihat antrean", "session:record": "Merekam konsultasi", "session:read": "Melihat sesi sendiri",
  "soap:edit": "Mengedit SOAP & kode", "soap:approve": "Menyetujui SOAP", "soap:submit": "Mengirim SOAP ke SIMRS",
  "visit:manage": "Mengelola antrean & unit", "user:manage": "Mengelola pengguna", "role:manage": "Mengelola peran & izin",
  "integration:manage": "Mengelola integrasi SIMRS", "settings:manage": "Mengelola pengaturan", "audit:read": "Melihat log audit",
  "hospital:manage": "Mengelola rumah sakit", "system:read": "Melihat status sistem",
};
export const ROLE_LABEL = { dokter: "Dokter", admin: "Admin RS", superadmin: "Superadmin" };

// logout: bersihkan sesi di tab ini saja (dipakai saat server sudah menolak token).
export function logout() { auth.token = null; auth.me = null; auth.hospital = null; store(null); storeHospital(null); }
// signOut: cabut token di server dulu supaya tidak bisa dipakai lagi, baru bersihkan sesi lokal. Gagal jaringan tidak menahan keluar.
export async function signOut() {
  const t = auth.token;
  logout();
  if (!t) return;
  try { await fetch("/v1/auth/logout", { method: "POST", headers: { Authorization: "Bearer " + t } }); } catch { /* token tetap kedaluwarsa sendiri */ }
}
// Lupa kata sandi: server selalu menjawab sukses (tidak membocorkan apakah akun ada); admin RS yang memutuskan.
export const requestPasswordReset = (username) => api("/auth/password-reset-requests", { method: "POST", json: { username } });

const ERR = {
  invalid_credentials: "Akun atau kata sandi salah.", rate_limited: "Terlalu banyak percobaan. Coba lagi sebentar lagi.",
  forbidden: "Role Anda tidak memiliki izin untuk aksi ini.",
  role_name_taken: "Kode role sudah dipakai di rumah sakit ini.", role_name_invalid: "Kode role: huruf kecil, angka, atau garis bawah, diawali huruf (2-40 karakter).",
  role_label_taken: "Nama tampilan role sudah dipakai di rumah sakit ini.", role_in_use: "Role masih dipakai pengguna; pindahkan mereka ke role lain dulu.",
  role_system_locked: "Role bawaan tidak dapat diubah atau dihapus.",
  hospital_context_forbidden: "Hanya pengelola platform yang dapat bekerja di rumah sakit lain.",
  role_escalation: "Anda tidak dapat memberikan izin administratif yang tidak Anda miliki.",
  account_locked: "Akun terkunci sementara karena terlalu banyak percobaan masuk yang gagal. Coba lagi nanti atau hubungi admin.",
  password_change_required: "Kata sandi sementara harus diganti terlebih dahulu.",
  consent_required: "Persetujuan pasien wajib sebelum merekam.", session_not_recording: "Sesi ini sudah tidak merekam.",
  session_not_editable: "Sesi sudah disetujui dan tidak bisa diedit.", flagged_not_acknowledged: "Ada kalimat bertanda; centang konfirmasi peninjauan.",
  soap_kosong: "SOAP masih kosong.", simrs_submit_failed: "SIMRS menolak/tidak merespons. Coba kirim ulang.",
  not_latest_version: "Ada versi SOAP yang lebih baru. Muat ulang halaman.", monthly_quota_exceeded: "Kuota bulanan terlampaui.",
  patient_access_denied: "Dokter tidak berhak atas pasien ini.", code_not_in_terminology: "Kode tidak ada di tabel terminologi.",
  session_not_found: "Sesi tidak ditemukan atau bukan milik Anda.", audio_too_large: "File audio terlalu besar.",
  unsupported_audio_type: "Format audio tidak didukung.",
  admin_required: "Hanya admin RS yang boleh membuka halaman ini.", user_not_found: "Pengguna tidak ditemukan.",
  email_invalid: "Format email tidak valid.", nip_invalid: "NIP hanya boleh huruf/angka/titik/strip (3-40 karakter).",
  identity_required: "Isi email atau NIP (dipakai untuk login).", username_invalid: "Nama pengguna tidak valid.",
  email_taken: "Email ini sudah dipakai akun lain.", nip_taken: "NIP ini sudah dipakai akun lain.",
  username_taken: "Nama pengguna sudah dipakai di RS ini.", simrs_user_id_taken: "ID dokter di SIMRS sudah dipakai di RS ini.",
  role_invalid: "Peran tidak valid.", password_too_short: "Kata sandi minimal 10 karakter.",
  password_unchanged: "Kata sandi baru harus berbeda dari yang lama.", current_password_wrong: "Kata sandi saat ini salah.",
  cannot_modify_self: "Anda tidak bisa menonaktifkan atau menurunkan peran akun Anda sendiri.",
  last_admin: "Setiap RS harus punya minimal satu admin aktif.", use_profile: "Ubah kata sandi sendiri lewat tab Profil Saya.",
  webhook_url_invalid: "URL webhook tidak valid (harus http/https, tanpa user:password).",
  origin_invalid: "Origin harus berbentuk https://host[:port] tanpa path.", adapter_unknown: "Adapter tidak dikenal.",
  key_not_found: "Kunci tidak ditemukan atau sudah dicabut.",
  superadmin_required: "Hanya superadmin yang boleh membuka halaman ini.", clinical_role_required: "Peran ini tidak punya akses data klinis.",
  hospital_not_found: "Rumah sakit tidak ditemukan.", hospital_name_taken: "Nama rumah sakit sudah dipakai.",
  status_invalid: "Filter status tidak valid.", group_invalid: "Filter jenis tidak valid.",
  submission_not_found: "Data pengiriman tidak ditemukan.", already_submitted: "SOAP ini sudah berhasil terkirim; tidak dikirim dua kali.",
  not_approved: "SOAP belum disetujui dokter, jadi belum boleh dikirim.",
  hospital_name_invalid: "Nama RS: huruf kecil, angka, dan tanda strip, 3-60 karakter (mis. rs-harapan-bandung).",
};
// Kode backend huruf besar (AUTH_INVALID_CREDENTIALS) dicocokkan ke kunci ERR (invalid_credentials); bila tidak ada, pakai pesan backend.
const codeKey = (c) => (c ? String(c).toLowerCase() : "");
export const errText = (e) => {
  if (!e) return "Terjadi kesalahan.";
  const k = codeKey(e.code);
  return ERR[k] || ERR[k.replace(/^auth_/, "")] || ERR[e.detail] || e.detail || "Terjadi kesalahan.";
};
