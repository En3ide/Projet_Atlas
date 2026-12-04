<script setup lang="ts">
type NetworkInterface = {
  name: string
  address: string
  mac: string
  netmask: string
  cidr: string | null
}

const api = useAtlasApi()
const preferences = useAtlasSettings().values
const selectedInterface = ref(String(preferences.value.defaultInterface))

//on récupère les interfaces disponibles sur la machine qui lance le backend
const {
  data: interfaces,
  status,
  error,
  refresh,
} = await useAsyncData(
  'network-interfaces',
  () => api<NetworkInterface[]>('/network/interfaces'),
  {
    server: false,
    default: () => [],
  },
)

//on affiche les messages directement dans le select
const placeholder = computed(() => {
  if (status.value === 'pending') return 'Chargement des interfaces…'
  if (error.value) return 'Impossible de récupérer les interfaces'
  if (interfaces.value.length === 0) return 'Aucune interface IPv4 disponible'
  return 'Interface réseau'
})

watch([status, interfaces], () => {
  if (status.value === 'pending') return
  if (
    status.value === 'success' &&
    !selectedInterface.value &&
    interfaces.value.some(
      (network) => network.name === preferences.value.defaultInterface,
    )
  ) {
    selectedInterface.value = String(preferences.value.defaultInterface)
  }
  if (
    status.value !== 'success' ||
    !interfaces.value.some(
      (network) => network.name === selectedInterface.value,
    )
  ) {
    selectedInterface.value = ''
  }
})

//on permet de relancer le chargement depuis une option du select
function retryIfRequested() {
  if (selectedInterface.value !== '__retry__') return
  selectedInterface.value = ''
  void refresh()
}

//on retrouve les informations de l'interface sélectionnée
const selectedNetwork = computed(() =>
  interfaces.value.find((network) => network.name === selectedInterface.value),
)
const emit = defineEmits<{
  select: [network: NetworkInterface | null]
}>()

//on transmet l'interface choisie à la page LAN
watch(
  selectedNetwork,
  (network) => {
    emit('select', network ?? null)
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <select
      id="network-interface"
      v-model="selectedInterface"
      class="network-select"
      aria-label="Interface réseau"
      :aria-invalid="Boolean(error)"
      :disabled="status === 'pending' || (!error && interfaces.length === 0)"
      @change="retryIfRequested"
    >
      <option disabled value="">
        {{ placeholder }}
      </option>

      <option v-if="error && status !== 'pending'" value="__retry__">
        Réessayer
      </option>
      <template v-if="!error && status === 'success'">
        <option
          v-for="network in interfaces"
          :key="`${network.name}-${network.address}`"
          :value="network.name"
        >
          {{ network.name }} — {{ network.cidr ?? network.address }}
        </option>
      </template>
    </select>
  </div>
</template>

<style scoped>
.network-select {
  width: 100%;
  padding: 10px 14px;
  border: 1px solid
    color-mix(in srgb, var(--atlas-accent, #00ff78) 25%, transparent);
  border-radius: 12px;
  background-color: var(--color-link);
  color: var(--color-text);
  font: inherit;
  cursor: pointer;
}

.network-select:focus-visible {
  outline: 2px solid var(--atlas-accent, #00ff78);
  outline-offset: 3px;
}

.network-select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
