<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import AppShell from "../components/AppShell.vue";
import { api, errText } from "../api.js";

const call = (path, options = {}) => api("/api" + path, { training: true, ...options });
const scenarios = ref({});
const scenario = ref("");
const selected = computed(() => scenarios.value[scenario.value]);
const sessions = ref([]);
const session = ref(null);
const segments = ref([]);
const approvedCount = computed(() => sessions.value.filter((item) => item.status === "approved").length);
const locked = computed(() => session.value?.status === "approved");
const consent = ref(false);
const reviewed = ref(false);
const recording = ref(false);
const saving = ref(false);
const reviewing = ref(false);
const training = ref(false);
const fileInput = ref(null);
const audio = ref(null);
const audioUrl = ref("");
const captureStatus = ref("");
const reviewStatus = ref("");
const error = ref("");
const runs = ref([]);
const runId = ref("");
const run = ref(null);
const percent = (value) => (value * 100).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + "%";
const statusLabel = { recorded: "Menunggu transkrip", draft: "Draf", approved: "Disetujui" };
const when = new Intl.DateTimeFormat("id-ID", { dateStyle: "short", timeStyle: "short" });
const tokens = ["angka", "obat", "negasi", "satuan"];
let stream, recorder, limit, poll, playbackEnd;
let closed = false;

function showError(reason) { error.value = errText(reason); }

async function refresh() {
  const data = await call("/studio");
  if (closed) return;
  scenarios.value = data.scenarios;
  scenario.value ||= Object.keys(data.scenarios)[0] || "";
  sessions.value = data.sessions.slice().sort((a, b) => b.created.localeCompare(a.created));
  runs.value = data.runs;
  training.value = data.training;
}

async function viewSession(id) {
  if (reviewing.value) return;
  reviewing.value = true;
  reviewed.value = false;
  error.value = "";
  reviewStatus.value = "";
  try {
    const [detail, file] = await Promise.all([
      call("/recordings/" + id),
      call("/recordings/" + id + "/audio", { download: true, timeout: 120000 }),
    ]);
    if (closed) return;
    clearPlayback();
    audio.value?.pause();
    if (audioUrl.value) URL.revokeObjectURL(audioUrl.value);
    audioUrl.value = URL.createObjectURL(file);
    session.value = detail;
    setSegments(detail.segments);
  } catch (reason) { showError(reason); }
  finally { reviewing.value = false; }
}

async function saveAudio(blob, caseId) {
  saving.value = true;
  error.value = "";
  captureStatus.value = "Menyimpan rekaman…";
  try {
    const saved = await call("/recordings/" + caseId, { method: "POST", body: blob, roleplayConsent: true });
    consent.value = false;
    captureStatus.value = "Rekaman tersimpan.";
    await refresh();
    if (!closed) await viewSession(saved.id);
  } catch (reason) { captureStatus.value = ""; showError(reason); }
  finally { saving.value = false; }
}

function releaseMicrophone() {
  clearTimeout(limit);
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  recording.value = false;
}

async function toggleCapture() {
  if (recording.value) {
    if (recorder.state === "recording") recorder.stop();
    return;
  }
  saving.value = true;
  error.value = "";
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (closed) { releaseMicrophone(); return; }
    const caseId = scenario.value;
    const capture = new MediaRecorder(stream);
    const chunks = [];
    recorder = capture;
    capture.addEventListener("dataavailable", ({ data }) => { if (data.size) chunks.push(data); });
    capture.addEventListener("stop", () => {
      const complete = recording.value;
      releaseMicrophone();
      if (complete && !closed) void saveAudio(new Blob(chunks, { type: capture.mimeType }), caseId);
    }, { once: true });
    capture.addEventListener("error", () => {
      releaseMicrophone();
      captureStatus.value = "";
      error.value = "Perekaman terputus. Coba rekam ulang atau unggah audio.";
    }, { once: true });
    capture.start(1000);
    recording.value = true;
    captureStatus.value = "Merekam…";
    limit = setTimeout(() => { if (capture.state === "recording") capture.stop(); }, 295000);
  } catch {
    releaseMicrophone();
    captureStatus.value = "";
    error.value = "Mikrofon belum dapat diakses. Izinkan mikrofon atau unggah audio.";
  } finally { saving.value = false; }
}

function upload(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (file && consent.value) void saveAudio(file, scenario.value);
}

function setSegments(rows) {
  segments.value = rows.map(({ start_ms, end_ms, text, raw_text }) => ({ raw_text, start: start_ms / 1000, end: end_ms / 1000, text }));
}

async function transcribe() {
  reviewing.value = true;
  error.value = "";
  reviewStatus.value = "Membuat draf dengan Whisper lokal…";
  try {
    const draft = await call("/recordings/" + session.value.id + "/transcribe", { method: "POST", timeout: 1125000 });
    session.value.status = "draft";
    setSegments(draft.segments);
    reviewStatus.value = draft.segments.length ? "Draf siap ditinjau." : "Ucapan belum terdeteksi. Tambah segmen secara manual.";
    await refresh();
  } catch (reason) { reviewStatus.value = ""; showError(reason); }
  finally { reviewing.value = false; }
}

function addSegment() {
  const end = session.value.duration_ms / 1000;
  const start = segments.value.at(-1)?.end || 0;
  segments.value.push({ start, end: Math.min(start + 10, end), text: "" });
}

function clearPlayback() { playbackEnd = undefined; }
function stopAtBoundary() {
  if (playbackEnd != null && audio.value.currentTime >= playbackEnd) audio.value.pause();
}

async function play(row) {
  if (row.start === "" || row.end === "" || row.start < 0 || row.end <= row.start ||
      row.end * 1000 > session.value.duration_ms + 0.001) {
    error.value = "Isi waktu mulai dan selesai sesuai durasi rekaman.";
    return;
  }
  try {
    audio.value.currentTime = row.start;
    playbackEnd = row.end;
    await audio.value.play();
  } catch { error.value = "Audio belum dapat diputar."; }
}

async function approve() {
  if (!segments.value.length || segments.value.some((row) => row.start === "" || row.end === "" || !row.text.trim())) {
    error.value = "Isi teks dan waktu setiap segmen sebelum menyetujui.";
    return;
  }
  reviewing.value = true;
  error.value = "";
  try {
    await call("/recordings/" + session.value.id + "/review", {
      method: "POST", json: {
        confirmed: reviewed.value,
        segments: segments.value.map((row) => ({
          start_ms: Math.round(row.start * 1000), end_ms: Math.round(row.end * 1000), text: row.text.trim(),
        })),
      },
    });
    session.value.status = "approved";
    reviewStatus.value = "Transkrip disetujui untuk data latih.";
    await refresh();
  } catch (reason) { showError(reason); }
  finally { reviewing.value = false; }
}

async function showRun() {
  clearTimeout(poll);
  const id = runId.value;
  if (!id) return;
  try {
    const result = await call("/runs/" + id);
    if (closed || runId.value !== id) return;
    run.value = result;
    training.value = result.running;
    if (training.value) poll = setTimeout(showRun, 3500);
  } catch (reason) {
    showError(reason);
    if (training.value && !closed) poll = setTimeout(showRun, 6000);
  }
}

async function train() {
  training.value = true;
  error.value = "";
  try {
    const started = await call("/runs", { method: "POST" });
    await refresh();
    runId.value = started.id;
    await showRun();
  } catch (reason) { training.value = false; showError(reason); }
}

onMounted(async () => {
  try {
    await refresh();
    if (runs.value.length) { runId.value = runs.value[0]; await showRun(); }
  } catch (reason) { showError(reason); }
});
onBeforeUnmount(() => {
  closed = true;
  clearTimeout(poll);
  if (recorder?.state === "recording") recorder.stop();
  releaseMicrophone();
  if (audioUrl.value) URL.revokeObjectURL(audioUrl.value);
});
</script>

<template>
  <AppShell title="Fine-tuning" crumb="MedVoice / Fine-tuning" :search="false">
    <p v-if="error" class="banner bad" role="alert">{{ error }} <button class="btn btn-sm" @click="error = ''">Tutup</button></p>
    <div class="training-grid">
      <section class="card training-card" aria-labelledby="simulation-title">
        <h2 id="simulation-title">Simulasi baru</h2>
        <label for="scenario">Skenario fiktif</label>
        <select id="scenario" v-model="scenario" class="input" :disabled="recording || saving">
          <option v-for="(item, id) in scenarios" :key="id" :value="id">{{ item.title }}</option>
        </select>
        <template v-if="selected">
          <p>{{ selected.role }}</p>
          <ol><li v-for="beat in selected.beats" :key="beat">{{ beat }}</li></ol>
        </template>
        <label class="check"><input v-model="consent" type="checkbox" :disabled="recording || saving">
          Kasus ini fiktif dan semua pemeran setuju rekamannya dipakai untuk pelatihan.</label>
        <div class="actions">
          <button class="btn btn-primary" :disabled="saving || !scenario || (!recording && !consent)" @click="toggleCapture">{{ recording ? "Selesai merekam" : "Mulai rekam" }}</button>
          <button class="btn" :disabled="saving || recording || !consent || !scenario" @click="fileInput.click()">Unggah audio</button>
          <input ref="fileInput" type="file" accept="audio/*,.webm,.mp4" hidden @change="upload">
        </div>
        <p class="caption">Durasi hingga 5 menit. Ukuran file hingga 32 MB.</p>
        <p v-if="captureStatus" class="caption" role="status">{{ captureStatus }}</p>
      </section>
      <section class="card training-card" aria-labelledby="recordings-title">
        <h2 id="recordings-title">Rekaman latihan</h2>
        <p class="caption">Latihan dari Sesi Manual Poli Umum tersimpan di <RouterLink to="/history">Riwayat Sesi</RouterLink>.</p>
        <p v-if="!sessions.length" class="caption">Belum ada rekaman.</p>
        <div v-else class="session-buttons">
          <button v-for="item in sessions" :key="item.id" class="btn" :aria-current="session?.id === item.id ? 'true' : undefined" :disabled="reviewing" @click="viewSession(item.id)">
            {{ scenarios[item.scenario]?.title }} · {{ statusLabel[item.status] }} · {{ when.format(new Date(item.created)) }}
          </button>
        </div>
        <template v-if="session">
          <h3>{{ locked ? "Transkrip disetujui" : "Tinjau transkrip" }}</h3>
          <audio ref="audio" :src="audioUrl" controls preload="metadata" @pause="clearPlayback" @timeupdate="stopAtBoundary" />
          <div v-if="!locked" class="actions">
            <button v-if="session.status === 'recorded'" class="btn btn-soft" :disabled="reviewing || training" @click="transcribe">Buat draf transkrip</button>
            <button class="btn" :disabled="reviewing" @click="addSegment">Tambah segmen</button>
          </div>
          <p v-if="!locked" class="caption">Cocokkan teks, angka, satuan, dan negasi dengan rekaman. Waktu ditulis dalam detik.</p>
          <div v-for="(row, index) in segments" :key="index" class="segment">
            <div class="time-fields">
              <label>Mulai <input v-model.number="row.start" class="input" type="number" min="0" step="0.001" :disabled="locked || reviewing"></label>
              <label>Selesai <input v-model.number="row.end" class="input" type="number" min="0" step="0.001" :disabled="locked || reviewing"></label>
            </div>
            <details v-if="row.raw_text && row.raw_text !== row.text" class="caption"><summary>Transkrip asli</summary>{{ row.raw_text }}</details>
            <textarea v-model="row.text" class="input transcript" :aria-label="'Transkrip segmen ' + (index + 1)" maxlength="1800" :readonly="locked || reviewing" />
            <div class="actions">
              <button class="btn btn-sm" @click="play(row)">Putar segmen {{ index + 1 }}</button>
              <button v-if="!locked" class="btn btn-sm" :disabled="reviewing" @click="segments.splice(index, 1)">Hapus segmen</button>
            </div>
          </div>
          <template v-if="!locked">
            <label class="check"><input v-model="reviewed" type="checkbox" :disabled="reviewing"> Saya sudah mendengarkan audio dan mencocokkan transkripnya.</label>
            <button class="btn btn-primary" :disabled="!reviewed || !segments.length || reviewing" @click="approve">Setujui untuk data latih</button>
          </template>
          <p v-if="reviewStatus" class="caption" role="status">{{ reviewStatus }}</p>
        </template>
      </section>
      <section class="card training-card run-card" aria-labelledby="runs-title">
        <h2 id="runs-title">Pelatihan Whisper</h2>
        <p>{{ approvedCount }} rekaman siap untuk data latih.</p>
        <button class="btn btn-primary" :disabled="!approvedCount || training || reviewing" @click="train">Jalankan fine-tuning</button>
        <label v-if="runs.length" class="run-select">Riwayat pelatihan
          <select v-model="runId" class="input" @change="showRun"><option v-for="id in runs" :key="id">{{ id }}</option></select>
        </label>
        <p v-if="run?.status === 'running'" role="status">Fine-tuning berjalan dengan {{ run.sessions }} rekaman latihan.</p>
        <template v-else-if="run?.test">
          <p role="status">Pelatihan selesai. WER uji sintetis {{ percent(run.test.baseline.wer_norm) }} → {{ percent(run.test.lora.wer_norm) }}.</p>
          <p class="caption">Kesalahan karakter {{ percent(run.test.baseline.cer) }} → {{ percent(run.test.lora.cer) }}.
            <span v-for="token in tokens" :key="token"> {{ token }} {{ run.test.baseline.clinical_tokens[token].hits }}/{{ run.test.baseline.clinical_tokens[token].total }} → {{ run.test.lora.clinical_tokens[token].hits }}/{{ run.test.lora.clinical_tokens[token].total }}.</span>
          </p>
        </template>
        <p v-else-if="run" class="banner" role="status">Run berhenti sebelum laporan tersimpan.</p>
        <pre v-if="run?.log.length">{{ run.log.join("\n") }}</pre>
      </section>
    </div>
  </AppShell>
</template>

<style scoped>
.training-grid { display: grid; grid-template-columns: minmax(0, .85fr) minmax(0, 1.15fr); gap: 16px; align-items: start; }
.training-card { padding: 18px; min-width: 0; }
.training-card h2 { margin: 0 0 12px; font-size: 18px; }
label { display: block; }
.check { display: flex; align-items: start; gap: 8px; margin: 14px 0; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.session-buttons { display: grid; gap: 6px; }
.session-buttons .btn { display: block; height: auto; min-height: 40px; padding-block: 8px; text-align: left; }
.session-buttons .btn[aria-current="true"] { border-color: var(--purple-600); }
audio { width: 100%; }
.segment { border-top: 1px solid var(--border); padding: 12px 0; }
.time-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px; }
.transcript { display: block; min-height: 64px; padding: 8px 10px; resize: vertical; }
.run-card { grid-column: 1 / -1; }
.run-select { display: grid; gap: 4px; max-width: 420px; margin-top: 12px; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; padding: 10px; background: var(--bg); border-radius: var(--radius-sm); }
@media (max-width: 760px) { .training-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
