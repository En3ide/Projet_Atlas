<script setup lang="ts">
const route = useRoute()
function reset() {
  window.location.reload()
}
</script>
<template>
  <aside
    class="presentation-banner"
    :class="{ 'full-width': route.path === '/login' }"
    aria-label="Mode présentation"
  >
    <p>
      <strong>Mode présentation</strong> · Données fictives et modifications
      temporaires.
    </p>
    <button type="button" @click="reset">Réinitialiser la démo</button>
  </aside>
</template>
<style scoped>
.presentation-banner {
  margin-left: var(--width-sidebar);
  padding: 14px 28px;
  display: flex;
  gap: 16px;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  background: var(--color-panel);
  border-bottom: 1px solid var(--color-border);
  color: var(--color-text);
}
.presentation-banner.full-width {
  margin-left: 0;
}
p {
  margin: 0;
  font-size: 13px;
}
strong {
  color: var(--atlas-accent);
}
button {
  padding: 8px 12px;
  background: var(--color-link);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  font: inherit;
  cursor: pointer;
}
button:hover {
  background: var(--color-link-hover);
}
button:focus-visible {
  outline: 2px solid var(--atlas-accent);
  outline-offset: 3px;
}
@media (max-width: 600px) {
  .presentation-banner {
    padding: 14px 20px;
  }
}
</style>
