<script setup>
// Permintaan "lupa kata sandi" yang menunggu keputusan. Pemohon mengajukan dari halaman login; admin memverifikasi
// identitasnya di luar sistem lalu menyetujui (kata sandi sementara tampil sekali) atau menolak dengan alasan.
// `base` sama dengan AdminUsers: /admin/users atau /platform/hospitals/{id}/users.
import { onMounted, ref, watch } from "vue";
import { Check, KeyRound, X } from "lucide-vue-next";
import { api, errText } from "../../api.js";
import { dateShort, initials } from "../../format.js";
import Modal from "../../components/Modal.vue";
import SecretModal from "../../components/SecretModal.vue";

const props = defineProps({ base: { type: String, default: "/admin/users" } });
const emit = defineEmits(["changed"]);

const items = ref([]), err = ref(""), busy = ref(false);
const approve = ref(null), reject = ref(null), note = ref(""), formErr = ref(""), secret = ref(null);

let seq = 0;
async function load() {
  const my = ++seq;                                          // respons lama (base sudah berganti) tidak boleh menimpa yang baru
  try {
    const r = await api(props.base + "/password-reset-requests");
    if (my === seq) { items.value = r.items || []; err.value = ""; }
  } catch (e) { if (my === seq) { items.value = []; err.value = errText(e); } }
}
onMounted(load);
watch(() => props.base, () => { items.value = []; load(); });
defineExpose({ load });

const login = (q) => q.email || q.nip || "@" + q.username;

async function doApprove() {
  const q = approve.value; busy.value = true; formErr.value = "";
  try {
    const r = await api(`${props.base}/password-reset-requests/${q.id}/approve`, { method: "POST" });
    approve.value = null;
    secret.value = { title: "Permintaan disetujui", who: q.display_name, login: q.email || q.nip || q.username, pw: r.temporary_password };
    await load(); emit("changed");
  } catch (e) { formErr.value = errText(e); await load(); } finally { busy.value = false; }
}
function openReject(q) { reject.value = q; note.value = ""; formErr.value = ""; }
async function doReject() {
  const q = reject.value; busy.value = true; formErr.value = "";
  try {
    await api(`${props.base}/password-reset-requests/${q.id}/reject`, { method: "POST", json: { note: note.value.trim() } });
    reject.value = null; await load(); emit("changed");
  } catch (e) { formErr.value = errText(e); } finally { busy.value = false; }
}
</script>

<template>
  <p v-if="err" class="banner bad" role="alert">{{ err }}</p>
  <section v-if="items.length" class="card adm-box rr" aria-label="Permintaan atur ulang kata sandi">
    <header class="adm-cardhead">
      <KeyRound :size="18" class="rr-ico" /><h2>Permintaan atur ulang kata sandi</h2><span class="adm-count">{{ items.length }}</span>
    </header>
    <p class="adm-hint rr-hint">Diajukan dari halaman login. Pastikan dulu pemohon memang pemilik akun (telepon atau tatap muka) sebelum menyetujui.</p>
    <ul class="rr-list">
      <li v-for="q in items" :key="q.id">
        <span class="avatar" style="width: 30px; height: 30px">{{ initials(q.display_name) }}</span>
        <div class="rr-who"><div class="adm-name">{{ q.display_name }}</div><div class="adm-sub">{{ login(q) }} · diajukan {{ dateShort(q.requested_at) }}</div></div>
        <span v-if="q.expired" class="adm-badge warn" title="Lebih dari 24 jam: minta pemohon mengajukan ulang">Kedaluwarsa</span>
        <button class="btn btn-primary adm-btn-sm" :disabled="q.expired" @click="approve = q; formErr = ''"><Check :size="14" />Setujui</button>
        <button class="btn adm-btn-sm" @click="openReject(q)"><X :size="14" />Tolak</button>
      </li>
    </ul>
  </section>

  <Modal v-if="approve" :width="480" label="Setujui permintaan" @close="approve = null">
    <h2 class="adm-modal-h">Setujui atur ulang kata sandi?</h2>
    <p class="muted">Kata sandi <b>{{ approve.display_name }}</b> diganti dengan kata sandi sementara yang ditampilkan sekali untuk Anda sampaikan. Semua sesi login akun ini berakhir, dan pemilik akun wajib membuat kata sandi baru saat masuk.</p>
    <p v-if="formErr" class="banner bad" role="alert" style="margin-top: 12px">{{ formErr }}</p>
    <div class="adm-modal-actions">
      <button class="btn" @click="approve = null">Batal</button>
      <button class="btn btn-primary" :disabled="busy" @click="doApprove">{{ busy ? "Memproses…" : "Ya, setujui" }}</button>
    </div>
  </Modal>

  <Modal v-if="reject" :width="480" label="Tolak permintaan" @close="reject = null">
    <form @submit.prevent="doReject">
      <h2 class="adm-modal-h">Tolak permintaan {{ reject.display_name }}?</h2>
      <div class="field"><label for="rr-note">Alasan penolakan</label>
        <textarea id="rr-note" v-model="note" class="adm-textarea" rows="3" minlength="3" maxlength="200" required placeholder="mis. identitas pemohon tidak dapat diverifikasi"></textarea>
        <span class="adm-hint">Tercatat di riwayat permintaan. Kata sandi akun tidak berubah.</span></div>
      <p v-if="formErr" class="banner bad" role="alert" style="margin-top: 12px">{{ formErr }}</p>
      <div class="adm-modal-actions">
        <button type="button" class="btn" @click="reject = null">Batal</button>
        <button class="btn btn-danger" :disabled="busy || note.trim().length < 3">{{ busy ? "Memproses…" : "Tolak permintaan" }}</button>
      </div>
    </form>
  </Modal>

  <SecretModal v-if="secret" v-bind="secret" @close="secret = null" />
</template>

<style scoped>
.rr { border-color: var(--purple-200, var(--border)); }
.rr-ico { color: var(--purple-600); flex: none; }
.rr-hint { padding: 0 20px 4px; }
.rr-list { list-style: none; margin: 0; padding: 0; }
.rr-list li { display: flex; align-items: center; gap: 10px; padding: 12px 20px; border-top: 1px solid var(--border); flex-wrap: wrap; }
.rr-who { flex: 1; min-width: 180px; }
</style>
