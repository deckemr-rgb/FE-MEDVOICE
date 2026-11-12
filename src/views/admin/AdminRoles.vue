<script setup>
// Peran & Izin (izin role:manage). Rute di server memeriksa IZIN, bukan peran; peran hanyalah kumpulan izin.
// Peran bawaan (dokter, admin) terkunci. Rumah sakit boleh membuat peran sendiri, mis. perawat yang boleh merekam
// tetapi tidak menyetujui SOAP, atau auditor yang hanya membaca log audit. Satu pengguna satu peran.
import { computed, onMounted, ref } from "vue";
import { Lock, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-vue-next";
import { PERM_LABEL, api, auth, can, errText } from "../../api.js";
import Modal from "../../components/Modal.vue";

const CLINICAL = ["queue:view", "session:record", "session:read", "soap:edit", "soap:approve", "soap:submit"];

const roles = ref([]), perms = ref([]), canManage = ref(false);
const err = ref(""), notice = ref(""), busy = ref(false), formErr = ref("");
const form = ref(null), del = ref(null);

async function load() {
  try { const r = await api("/admin/roles"); roles.value = r.roles; perms.value = r.permissions; canManage.value = r.can_manage; err.value = ""; }
  catch (e) { err.value = errText(e); }
}
onMounted(load);

const permLabel = computed(() => ({ ...PERM_LABEL, ...Object.fromEntries(perms.value.map((p) => [p.code, p.label])) }));
// Pengelola platform tanpa konteks RS hanya melihat peran platform (terkunci); peran RS dikelola setelah memilih RS di sidebar.
const platformOnly = computed(() => can("hospital:manage") && !auth.hospital);
const groups = computed(() => [
  ["Kerja klinis", perms.value.filter((p) => CLINICAL.includes(p.code))],
  ["Administrasi rumah sakit", perms.value.filter((p) => !CLINICAL.includes(p.code))],
]);
// Izin administratif hanya bisa diberikan oleh orang yang memegangnya sendiri (server menolak dengan ROLE_ESCALATION).
const grantable = (code) => CLINICAL.includes(code) || can(code) || can("hospital:manage");

function openNew() { formErr.value = ""; form.value = { code: null, label: "", description: "", permissions: ["queue:view", "session:record", "session:read"] }; }
function openEdit(r) { formErr.value = ""; form.value = { code: r.code, label: r.label, description: r.description || "", permissions: [...r.permissions] }; }
function toggle(code) {
  const p = form.value.permissions, i = p.indexOf(code);
  if (i >= 0) p.splice(i, 1); else p.push(code);
}
async function save() {
  const f = form.value; formErr.value = ""; busy.value = true;
  const body = { label: f.label, description: f.description, permissions: f.permissions };
  try {
    if (f.code) await api("/admin/roles/" + encodeURIComponent(f.code), { method: "PUT", json: body });
    else await api("/admin/roles", { method: "POST", json: body });
    form.value = null; notice.value = f.code ? `Peran ${f.label} diperbarui; izinnya langsung berlaku untuk penggunanya.` : `Peran ${f.label} dibuat.`;
    await load();
  } catch (e) { formErr.value = errText(e); } finally { busy.value = false; }
}
async function remove() {
  const r = del.value; busy.value = true; err.value = "";
  try { await api("/admin/roles/" + encodeURIComponent(r.code), { method: "DELETE" }); del.value = null; notice.value = `Peran ${r.label} dihapus.`; await load(); }
  catch (e) { del.value = null; err.value = errText(e); } finally { busy.value = false; }
}
</script>

<template>
  <div class="adm-wrap adm-wide">
    <p v-if="err" class="banner bad" role="alert">{{ err }}</p>
    <p v-if="notice" class="adm-ok" role="status">{{ notice }}</p>
    <p v-if="platformOnly" class="banner info"><span>Ini peran untuk akun platform. Untuk melihat atau mengatur peran sebuah rumah sakit, pilih rumah sakitnya di <b>Bekerja di</b> pada sidebar.</span></p>

    <section class="card adm-box">
      <header class="adm-cardhead">
        <ShieldCheck :size="18" class="rl-ico" /><h2>Peran</h2><span class="adm-count">{{ roles.length }}</span>
        <button v-if="canManage" class="btn btn-primary adm-btn-sm adm-spacer" @click="openNew"><Plus :size="15" />Buat peran</button>
      </header>
      <ul class="rl-list">
        <li v-for="r in roles" :key="r.code">
          <div class="rl-head">
            <div class="rl-title"><b>{{ r.label }}</b>
              <span v-if="r.is_system" class="adm-badge"><Lock :size="11" />Bawaan</span>
              <span class="adm-sub">{{ r.users }} pengguna</span></div>
            <div v-if="canManage && !r.is_system" class="rl-act">
              <button class="adm-ib" :aria-label="'Ubah peran ' + r.label" title="Ubah" @click="openEdit(r)"><Pencil :size="16" /></button>
              <button class="adm-ib" :aria-label="'Hapus peran ' + r.label" :title="r.users ? 'Masih dipakai pengguna' : 'Hapus'" :disabled="r.users > 0" @click="del = r"><Trash2 :size="16" /></button>
            </div>
          </div>
          <p v-if="r.description" class="adm-sub rl-desc">{{ r.description }}</p>
          <div class="rl-chips"><span v-for="p in r.permissions" :key="p" class="rl-chip" :class="{ adm: !CLINICAL.includes(p) }">{{ permLabel[p] || p }}</span></div>
        </li>
      </ul>
    </section>
    <p class="adm-hint">Setiap pengguna memakai satu peran, dipilih di halaman Pengguna. Peran bawaan tidak bisa diubah. Perubahan izin sebuah peran langsung berlaku untuk semua penggunanya tanpa perlu login ulang.</p>

    <Modal v-if="form" :width="640" :label="form.code ? 'Ubah peran' : 'Buat peran'" @close="form = null">
      <form @submit.prevent="save">
        <h2 class="adm-modal-h">{{ form.code ? "Ubah peran" : "Buat peran" }}</h2>
        <div class="adm-form" style="margin-top: 12px">
          <div class="field adm-full"><label for="rl-n">Nama peran</label><input id="rl-n" v-model="form.label" class="input" required maxlength="60" placeholder="Perawat, Auditor, Pendaftaran…" autocomplete="off" /></div>
          <div class="field adm-full"><label for="rl-d">Keterangan (opsional)</label><input id="rl-d" v-model="form.description" class="input" maxlength="300" autocomplete="off" /></div>
        </div>
        <fieldset v-for="[title, list] in groups" :key="title" class="rl-group">
          <legend>{{ title }}</legend>
          <label v-for="p in list" :key="p.code" class="rl-perm" :class="{ off: !grantable(p.code) }">
            <input type="checkbox" :checked="form.permissions.includes(p.code)" :disabled="!grantable(p.code)" @change="toggle(p.code)" />
            <span><b>{{ p.label }}</b><small>{{ p.description }}<template v-if="!grantable(p.code)"> Anda tidak memegang izin ini, jadi tidak bisa memberikannya.</template></small></span>
          </label>
        </fieldset>
        <p v-if="formErr" class="banner bad" role="alert" style="margin-top: 14px">{{ formErr }}</p>
        <div class="adm-modal-actions"><button type="button" class="btn" @click="form = null">Batal</button>
          <button class="btn btn-primary" :disabled="busy || !form.permissions.length">{{ busy ? "Menyimpan…" : form.code ? "Simpan perubahan" : "Buat peran" }}</button></div>
      </form>
    </Modal>

    <Modal v-if="del" :width="460" label="Hapus peran" @close="del = null">
      <h2 class="adm-modal-h">Hapus peran {{ del.label }}?</h2>
      <p class="muted">Peran ini tidak dipakai pengguna mana pun. Setelah dihapus, peran tidak bisa dipilih lagi.</p>
      <div class="adm-modal-actions"><button class="btn" @click="del = null">Batal</button><button class="btn btn-danger" :disabled="busy" @click="remove">{{ busy ? "Menghapus…" : "Ya, hapus" }}</button></div>
    </Modal>
  </div>
</template>

<style scoped>
.rl-ico { color: var(--purple-600); flex: none; }
.rl-list { list-style: none; margin: 0; padding: 0; }
.rl-list li { padding: 16px 20px; border-top: 1px solid var(--border); display: grid; gap: 8px; }
.rl-head { display: flex; align-items: center; gap: 10px; }
.rl-title { display: flex; align-items: center; gap: 10px; flex: 1; flex-wrap: wrap; font-size: 15px; }
.rl-act { display: flex; gap: 2px; }
.rl-desc { margin: 0; }
.rl-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.rl-chip { padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--purple-50); color: var(--purple-700); }
.rl-chip.adm { background: var(--warning-bg); color: var(--warning); }
.rl-group { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 10px 14px 12px; margin: 14px 0 0; display: grid; gap: 8px; }
.rl-group legend { padding: 0 6px; font-size: 12px; font-weight: 700; color: var(--muted); }
.rl-perm { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; }
.rl-perm.off { cursor: not-allowed; opacity: .6; }
.rl-perm input { margin-top: 3px; flex: none; }
.rl-perm span { display: grid; }
.rl-perm small { color: var(--muted); font-size: 12px; }
</style>
