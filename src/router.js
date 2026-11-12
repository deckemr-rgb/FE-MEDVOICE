import { createRouter, createWebHashHistory } from "vue-router";
import { auth, canAdmin, homePath, mustChangePassword } from "./api.js";

// Hash history: StaticFiles(html=True) di /ui tidak punya fallback SPA, dan fragmen tidak terkirim ke server/log.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/login", component: () => import("./views/LoginView.vue"), meta: { public: true } },
    { path: "/", redirect: "/queue" },
    { path: "/queue", component: () => import("./views/QueueView.vue") },
    { path: "/history", component: () => import("./views/HistoryView.vue") },
    { path: "/session/:id", component: () => import("./views/SessionView.vue") },
    { path: "/profil", component: () => import("./views/ProfileView.vue") },
    { path: "/ganti-sandi", component: () => import("./views/ForcePasswordView.vue") },
    { path: "/admin/:page", component: () => import("./views/AdminView.vue") },
    { path: "/platform/:rest(.*)*", redirect: "/admin/pengguna" },              // alamat lama: daftar RS kini di halaman Pengguna
    { path: "/:rest(.*)*", redirect: "/queue" },
  ],
});

router.beforeEach((to) => {
  if (!to.meta.public && !auth.token) return { path: "/login", query: to.fullPath !== "/queue" ? { next: to.fullPath } : {} };
  if (!auth.token) return;
  // Kata sandi sementara: hanya halaman ganti kata sandi yang bisa dibuka sampai diganti (server juga menolak fitur lain).
  if (mustChangePassword()) return to.path === "/ganti-sandi" ? undefined : "/ganti-sandi";
  if (to.path === "/login" || to.path === "/ganti-sandi") return homePath();
  // Penjaga UI per peran (server tetap menegakkan 403; ini hanya merapikan tampilan): bagian /admin hanya untuk admin RS & superadmin.
  if (to.path.startsWith("/admin") && !canAdmin()) return "/queue";
});
