<script setup lang="ts">
const auth = useAtlasAuth()
const items = [
  { icon: 'stream', route: '/', label: 'Caméras', permission: 'cameras.read' },
  {
    icon: 'dashboard',
    route: '/dashboard',
    label: 'Dashboard',
    permission: 'dashboard.read',
  },
  {
    icon: 'cloud',
    route: '/cloud',
    label: 'Fichiers NAS',
    permission: 'nas.read',
  },
  {
    icon: 'terminal',
    route: '/terminal',
    label: 'Terminal',
    permission: 'terminal.connect',
  },
  { icon: 'lan', route: '/lan', label: 'Réseau', permission: 'network.scan' },
  {
    icon: 'settings',
    route: '/settings',
    label: 'Configuration',
    permission: '',
  },
]
const visible = computed(() =>
  items.filter((item) => !item.permission || auth.can(item.permission)),
)
const error = ref('')
async function logout() {
  try {
    await auth.logout()
  } catch {
    error.value = 'Déconnexion impossible. Réessaie.'
  }
}
</script>
<template>
  <nav aria-label="Navigation principale">
    <!--on attend le navigateur pour afficher les liens selon les droits du compte-->
    <ClientOnly>
      <ul class="nav-ul">
        <li v-for="item in visible" :key="item.route">
          <NuxtLink
            :to="item.route"
            class="nav-a root-a"
            :aria-label="item.label"
            :title="item.label"
            ><span class="material-icons" aria-hidden="true">{{
              item.icon
            }}</span></NuxtLink
          >
        </li>
        <li class="nav-space"><div class="div-nav-space"></div></li>
        <li>
          <button
            type="button"
            class="nav-a root-a logout-button"
            aria-label="Se déconnecter"
            title="Se déconnecter"
            @click="logout"
          >
            <span class="material-icons" aria-hidden="true">logout</span>
          </button>
        </li>
      </ul>
      <p v-if="error" role="alert">{{ error }}</p>
      <template #fallback>
        <ul class="nav-ul" aria-hidden="true"></ul>
      </template>
    </ClientOnly>
  </nav>
</template>
<style scoped>
.nav-ul > li {
  flex-shrink: 0;
}

.logout-button {
  border: 0;
  cursor: pointer;
  color: inherit;
  font: inherit;
}
</style>
