<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ChevronDown, Download, Eye, Filter, MoreHorizontal, Search } from "lucide-vue-next";
import { api, canTrain, errText } from "../api.js";
import { dateShort, dur, initials } from "../format.js";
import AppShell from "../components/AppShell.vue";

const route = useRoute(), router = useRouter();
const PAGE = 8;
const q = ref(typeof route.query.q === "string" ? route.query.q : ""), status = ref(""), page = ref(1);
const data = ref(null), err = ref(""), loading = ref(false), menu = ref(null);
const STATUS = {
  submitted: ["pill-info", "Terkirim"], approved: ["pill-success", "Disetujui"], review: ["pill-warning", "Perlu review"], failed: ["pill-danger", "Gagal"],
  processing: ["pill-purple", "Diproses"], recording: ["pill-danger", "Merekam"], cancelled: ["", "Dibatalkan"],
};

let timer;
let request = 0;
const exporting = ref(false), archive = ref(null), archiveErr = ref("");
async function loadArchive(event) {
  if (!event.target.open || archive.value) return;
  archiveErr.value = "";
  try { archive.value = await api("/api/history-archive", { training: true }); }
  catch (e) { archiveErr.value = errText(e); }
}
async function load() {
  const current = ++request;
  loading.value = true; err.value = "";
  try {
    const p = new URLSearchParams({ limit: PAGE, offset: (page.value - 1) * PAGE });
    if (q.value.trim()) p.set("q", q.value.trim());
    if (status.value) p.set("status", status.value);
    const result = await api("/sessions?" + p);
    if (current === request) data.value = result;
  } catch (e) { if (current === request) err.value = errText(e); } finally { if (current === request) loading.value = false; }
}
onMounted(load);
watch(page, load);
watch(status, () => { if (page.value !== 1) page.value = 1; else load(); });
watch(q, () => { clearTimeout(timer); timer = setTimeout(() => { page.value = 1; load(); }, 300); });
watch(() => route.query.q, (v) => { if (typeof v === "string" && v !== q.value) q.value = v; });

const total = computed(() => data.value?.total || 0);
const pages = computed(() => Math.max(1, Math.ceil(total.value / PAGE)));
const visiblePages = computed(() => Array.from({ length: Math.min(5, pages.value) }, (_, i) =>
  Math.max(1, Math.min(page.value - 2, pages.value - 4)) + i));
const from = computed(() => (total.value ? (page.value - 1) * PAGE + 1 : 0));
const to = computed(() => Math.min(total.value, page.value * PAGE));
const open = (s) => router.push(`/session/${s.id}`);

async function csv() {
  exporting.value = true;
  try {
  const query = new URLSearchParams({ limit: 50, q: q.value.trim(), status: status.value });
  const sessions = new Map();
  let offset = 0;
  do {
    query.set("offset", offset);
    const result = await api("/sessions?" + query);
    for (const s of result.items) sessions.set(s.id, s);
    offset += result.items.length;
    if (!result.items.length || offset >= result.total) break;
  } while (true);
  const rows = [["Waktu", "Pasien", "No. RM", "No. rawat", "Kode ICD-10", "Durasi", "Status"], ...Array.from(sessions.values()).map((s) => [
    dateShort(s.created_at), s.patient?.name || "", s.patient?.rm || "", s.no_rawat, s.icd10 || "", dur(s.duration_s), (STATUS[s.status] || [0, s.status])[1]])];
  const body = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\n");
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob(["﻿" + body], { type: "text/csv" })), download: "riwayat-sesi.csv" });
  a.click(); URL.revokeObjectURL(a.href);
  } catch (e) { err.value = errText(e); } finally { exporting.value = false; }
}
</script>

<template>
  <AppShell title="Riwayat Sesi" crumb="Dokumentasi" :search="false">
    <div class="bar">
      <label class="srch"><Search :size="16" /><input v-model="q" placeholder="Cari nama atau no. RM" aria-label="Cari" /></label>
      <label class="sel"><Filter :size="16" />
        <select v-model="status" aria-label="Status">
          <option value="">Status: Semua</option><option v-for="(v, k) in STATUS" :key="k" :value="k">{{ v[1] }}</option>
        </select><ChevronDown :size="14" />
      </label>
      <button class="btn sp" :disabled="exporting || !data?.items.length" @click="csv"><Download :size="16" />Ekspor CSV</button>
    </div>
    <p v-if="err" class="banner bad" role="alert">{{ err }}</p>

    <section class="card">
      <div class="scroll">
        <table>
          <thead><tr><th class="wide">WAKTU</th><th>PASIEN</th><th class="wide">KODE ICD-10</th><th class="wide">DURASI REKAM</th><th class="wide">STATUS</th><th><span class="sr-only">Aksi</span></th></tr></thead>
          <tbody>
            <tr v-for="s in data?.items || []" :key="s.id" class="r" tabindex="0" @click="open(s)" @keydown.enter="open(s)">
              <td class="wide tm">{{ dateShort(s.created_at) }}</td>
              <td>
                <div class="pt">
                  <span class="avatar">{{ initials(s.patient?.name || s.no_rawat) }}</span>
                  <div>
                    <div class="nm">{{ s.patient?.name || s.no_rawat }}</div>
                    <div v-if="s.patient" class="caption">RM {{ s.patient.rm }}</div>
                    <div class="compact">
                      <span class="caption">{{ dateShort(s.created_at) }} · {{ dur(s.duration_s) }}</span>
                      <span v-if="s.icd10" class="caption cd">{{ s.icd10 }}</span>
                      <span class="pill" :class="(STATUS[s.status] || [''])[0]">{{ (STATUS[s.status] || [0, s.status])[1] }}</span>
                    </div>
                  </div>
                </div>
              </td>
              <td class="wide cd">{{ s.icd10 || "—" }}</td>
              <td class="wide tm">{{ dur(s.duration_s) }}</td>
              <td class="wide"><span class="pill" :class="(STATUS[s.status] || [''])[0]">{{ (STATUS[s.status] || [0, s.status])[1] }}</span></td>
              <td class="mn" @click.stop>
                <button class="ib" aria-label="Aksi" @click="menu = menu === s.id ? null : s.id"><MoreHorizontal :size="18" /></button>
                <div v-if="menu === s.id" class="menu card"><button @click="open(s)"><Eye :size="14" />Buka sesi</button></div>
              </td>
            </tr>
            <tr v-if="data && !data.items.length"><td colspan="6" class="empty">{{ loading ? "Memuat…" : "Belum ada sesi yang cocok." }}</td></tr>
          </tbody>
        </table>
      </div>
      <footer class="pg">
        <span class="caption">Menampilkan {{ from }}–{{ to }} dari {{ total }} sesi</span>
        <div class="pn">
          <button class="btn btn-sm" :disabled="page <= 1" @click="page--">Sebelumnya</button>
          <button v-for="n in visiblePages" :key="n" class="btn btn-sm num" :class="{ cur: n === page }" @click="page = n">{{ n }}</button>
          <button class="btn btn-sm" :disabled="page >= pages" @click="page++">Berikutnya</button>
        </div>
      </footer>
    </section>
    <details v-if="canTrain()" class="card" style="margin-top:16px;padding:16px" @toggle="loadArchive">
      <summary>Arsip sesi lokal terdahulu</summary>
      <p v-if="archiveErr" role="alert">{{ archiveErr }}</p>
      <p v-else-if="!archive">Memuat arsip…</p>
      <p v-else-if="!archive.length">Belum ada arsip untuk akun ini.</p>
      <template v-else>
        <p>{{ archive.length }} sesi arsip · hanya baca</p>
        <details v-for="s in archive" :key="s.id">
          <summary>{{ dateShort(s.created_at) }} · {{ s.no_rawat }} · {{ (STATUS[s.status] || ['', s.status])[1] }}</summary>
          <p>{{ s.segments }} segmen transkrip di sumber.</p>
          <p v-for="(row, i) in s.soap" :key="i"><b>{{ row.section }}</b> {{ row.text }}</p>
          <p v-if="!s.soap?.length">Belum ada SOAP di arsip.</p>
        </details>
      </template>
    </details>
  </AppShell>
</template>

<style scoped>
.bar { display: flex; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
.srch, .sel { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--subtle); }
.srch { flex: 1; min-width: 220px; max-width: 320px; } .srch input { flex: 1; border: 0; outline: 0; background: none; color: var(--ink); min-width: 0; }
.sel select { appearance: none; border: 0; outline: 0; background: none; color: var(--ink); padding-right: 4px; cursor: pointer; } .sp { margin-left: auto; }
.scroll { container-type: inline-size; } table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 11px; font-weight: 600; letter-spacing: .06em; color: var(--subtle); padding: 14px 16px; border-bottom: 1px solid var(--border); }
td { padding: 10px 16px; border-bottom: 1px solid var(--border); height: 60px; } .r { cursor: pointer; } .r:hover td, .r:focus-visible td { background: var(--purple-50); }
.tm { color: var(--muted); font-variant-numeric: tabular-nums; } .cd { color: var(--purple-600); font-weight: 700; }
.pt { display: flex; align-items: center; gap: 12px; overflow-wrap: anywhere; } .nm { font-weight: 600; line-height: 1.25; }
.compact { display: none; }
.mn { position: relative; width: 56px; } .ib { width: 32px; height: 32px; border: 0; background: none; border-radius: 6px; color: var(--muted); display: grid; place-items: center; } .ib:hover { background: var(--bg); }
.menu { position: absolute; right: 12px; top: 44px; z-index: 5; padding: 6px; box-shadow: var(--shadow-pop); } .menu button { display: flex; align-items: center; gap: 8px; border: 0; background: none; padding: 8px 12px; border-radius: 6px; white-space: nowrap; } .menu button:hover { background: var(--bg); }
.empty { text-align: center; color: var(--muted); padding: 40px; }
.pg { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; gap: 12px; flex-wrap: wrap; } .pn { display: flex; gap: 6px; flex-wrap: wrap; }
.num.cur { background: var(--purple-600); border-color: var(--purple-600); color: #fff; }
@container (width < 720px) {
  .wide { display: none; }
  th, td { padding-inline: 12px; }
  .compact { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; margin-top: 4px; }
}
</style>
