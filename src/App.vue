<script setup>
import { useRouter } from "vue-router";
import { logout, setMustChangeHandler, setUnauthorizedHandler } from "./api.js";

const router = useRouter();
setUnauthorizedHandler(() => {
  logout();
  const cur = router.currentRoute.value;
  if (cur.path !== "/login") router.replace({ path: "/login", query: cur.path === "/ganti-sandi" ? {} : { next: cur.fullPath } });
});
setMustChangeHandler(() => { if (router.currentRoute.value.path !== "/ganti-sandi") router.replace("/ganti-sandi"); });
</script>

<template><router-view /></template>
