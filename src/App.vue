<script setup></script>

<template>
  <div class="app-shell">
    <header class="top-nav">
      <RouterLink to="/" class="nav-link">Import</RouterLink>
      <RouterLink to="/database-browser" class="nav-link">Database Browser</RouterLink>
    </header>
    <RouterView />
  </div>
</template>

<style scoped>
.app-shell { min-height: 100vh; }
.top-nav {
  max-width: 1240px;
  margin: 14px auto 0;
  padding: 0 18px;
  display: flex;
  gap: 10px;
}
.nav-link {
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid #c7d3e3;
  background: #fff;
  color: #334a67;
  text-decoration: none;
  font-size: 13px;
  font-weight: 600;
}
.nav-link.router-link-active {
  border-color: #3a6ea8;
  color: #1f4f85;
  background: #eef4fd;
}
</style>
