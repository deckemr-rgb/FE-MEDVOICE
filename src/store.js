import { reactive } from "vue";

// Status UI lintas halaman (bukan data klinis): sesi yang sedang dikerjakan untuk tautan "Sesi Aktif" dan pasien berikutnya.
// unit: unit/poli dokter hari ini (dari antrean di database); notif: pemberitahuan lonceng + kapan terakhir dimuat.
export const app = reactive({ activeSessionId: null, navOpen: false, unit: "", notif: [], notifAt: 0 });
