<script setup>
// Bagian admin. Halaman yang tampil mengikuti IZIN pengguna (adminPages di api.js), bukan nama perannya:
// admin RS melihat pengguna, peran, antrean, integrasi, pengaturan; pengelola platform melihat rumah sakit + pengguna,
// log audit, dan status sistem; peran buatan RS melihat halaman sesuai izinnya. Profil sendiri ada di menu "Profil Saya".
import { computed } from "vue";
import { useRoute } from "vue-router";
import { adminPages, auth, isSuperadmin } from "../api.js";
import AppShell from "../components/AppShell.vue";
import AdminIntegration from "./admin/AdminIntegration.vue";
import AdminRoles from "./admin/AdminRoles.vue";
import AdminSettings from "./admin/AdminSettings.vue";
import AdminUsers from "./admin/AdminUsers.vue";
import AdminVisits from "./admin/AdminVisits.vue";
import AuditLog from "./admin/AuditLog.vue";
import SuperadminUsers from "./admin/SuperadminUsers.vue";
import SystemStatus from "./admin/SystemStatus.vue";

const route = useRoute();
// Alamat halaman yang bukan haknya jatuh ke halaman admin pertama miliknya; server juga menolak datanya.
const pages = computed(() => adminPages());
const page = computed(() => (pages.value.find((x) => x.page === route.params.page) || pages.value[0] || { page: "" }).page);
const title = computed(() => pages.value.find((x) => x.page === page.value)?.label || "Admin");
</script>

<template>
  <AppShell :title="title" :crumb="auth.me?.acting_hospital ? 'Platform › ' + auth.me.acting_hospital : isSuperadmin() ? 'Platform' : 'Admin RS'" :search="false">
    <template v-if="page === 'pengguna'">
      <SuperadminUsers v-if="isSuperadmin()" />
      <AdminUsers v-else />
    </template>
    <AdminRoles v-else-if="page === 'peran'" />
    <AdminVisits v-else-if="page === 'antrean'" />
    <SystemStatus v-else-if="page === 'sistem'" />
    <AdminIntegration v-else-if="page === 'integrasi'" />
    <AdminSettings v-else-if="page === 'pengaturan'" />
    <div v-else-if="page === 'audit'" class="adm-wrap adm-wide"><AuditLog /></div>
  </AppShell>
</template>
