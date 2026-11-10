import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";

// Hasil build ke frontend/dist, dilayani nginx (Dockerfile + docker-compose.yml di folder ini) yang mem-proxy /v1
// ke engine API (API_UPSTREAM di .env). Frontend di-deploy terpisah dari backend.
// Dev: `npm run dev` + engine di API_HOST_PORT backend (backend/scripts/run-local.ps1 atau docker compose).
// Port dev dan alamat engine dibaca dari frontend/.env (DEV_PORT, DEV_API_UPSTREAM) agar bisa diubah bila bentrok.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    base: "/ui/",
    plugins: [vue()],
    build: { outDir: "dist", emptyOutDir: true, sourcemap: false },
    server: {
      port: Number(env.DEV_PORT || 5173),
      proxy: { "/v1": { target: env.DEV_API_UPSTREAM || "http://localhost:8000", changeOrigin: true, ws: true } },
    },
  };
});
