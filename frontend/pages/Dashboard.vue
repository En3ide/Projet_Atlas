<script setup lang="ts">
import type { Metrics, MetricPoint } from '~/types/metrics'
import type { ScanSummary } from '~/types/network-scan'
import { presentationHistory } from '~/utils/presentation'
const presentation = useAtlasPresentation()
const lastScan = useState<ScanSummary | null>('last-network-scan', () => null)
const MetricLineChart = defineAsyncComponent(
  () => import('~/components/MetricLineChart.vue'),
)
const api = useAtlasApi()
const { values: preferences, formatDate } = useAtlasSettings()
const refreshSeconds = computed(() => Number(preferences.value.refreshSeconds))
const historyMinutes = computed(() => Number(preferences.value.historyMinutes))
const metricAlerts = computed(() => {
  if (!preferences.value.alertsEnabled || !metrics.value || error.value)
    return []
  return [
    ['CPU', metrics.value.cpu.usagePercent, preferences.value.cpuThreshold],
    [
      'RAM',
      metrics.value.memory.usedPercent,
      preferences.value.memoryThreshold,
    ],
    [
      'Stockage',
      metrics.value.disk?.usedPercent,
      preferences.value.diskThreshold,
    ],
  ]
    .filter(
      ([, value, threshold]) =>
        value != null && Number(value) >= Number(threshold),
    )
    .map(
      ([label, value]) =>
        `${label} : ${Number(value).toFixed(1)} % — seuil atteint`,
    )
})
const metrics = ref<Metrics | null>(null)
const error = ref('')
const loading = ref(false)
const cpuHistory = ref<MetricPoint[]>([])
const memoryHistory = ref<MetricPoint[]>([])
let timer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | undefined
let disposed = false
function percent(value: number | null | undefined) {
  return value == null ? 'Indisponible' : `${value.toFixed(1)} %`
}
function bytes(value: number) {
  return (
    (value / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) +
    ' Gio'
  )
}
function uptime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${Math.floor(minutes / 1440)} j ${Math.floor(minutes / 60) % 24} h ${minutes % 60} min`
}
function append(points: MetricPoint[], point: MetricPoint) {
  return [...points, point]
    .filter(
      (item) =>
        Date.parse(item.time) >= Date.now() - historyMinutes.value * 60_000,
    )
    .slice(-2000)
}

//on actualise les mesures sans superposer les requêtes
async function refresh() {
  if (loading.value || disposed) return
  clearTimeout(timer)
  loading.value = true
  controller = new AbortController()
  const timeout = setTimeout(() => controller?.abort(), 8000)
  try {
    const result = await api<Metrics>('/metrics', {
      signal: controller.signal,
      retry: 0,
    })
    if (disposed) return
    if (
      !result.server ||
      !result.cpu ||
      !result.memory ||
      !Array.isArray(result.interfaces) ||
      !Number.isFinite(Date.parse(result.sampledAt))
    )
      throw new Error('Invalid metrics')
    metrics.value = result
    error.value = ''
    cpuHistory.value = append(cpuHistory.value, {
      time: result.sampledAt,
      value: result.cpu.usagePercent,
    })
    memoryHistory.value = append(memoryHistory.value, {
      time: result.sampledAt,
      value: result.memory.usedPercent,
    })
  } catch {
    if (disposed) return
    error.value =
      'Impossible de récupérer les métriques. Les dernières valeurs reçues sont conservées.'
    const time = new Date().toISOString()
    cpuHistory.value = append(cpuHistory.value, { time, value: null })
    memoryHistory.value = append(memoryHistory.value, { time, value: null })
  } finally {
    clearTimeout(timeout)
    loading.value = false
    if (!disposed) timer = setTimeout(refresh, refreshSeconds.value * 1000)
  }
}
onMounted(() => {
  if (presentation.enabled) {
    const history = presentationHistory(
      historyMinutes.value,
      refreshSeconds.value,
    )
    cpuHistory.value = history.cpu
    memoryHistory.value = history.memory
    lastScan.value ??= {
      network: '192.0.2.0/24',
      scannedAt: new Date().toISOString(),
      deviceCount: 6,
    }
  }
  void refresh()
})
//on arrête les requêtes et le rafraîchissement quand on quitte le dashboard
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(timer)
  controller?.abort()
})
</script>

<template>
  <div class="contenu dashboard">
    <header class="dashboard-header">
      <div>
        <h1>Dashboard</h1>
        <p>
          {{
            presentation.enabled
              ? 'Supervision simulée d’une infrastructure de démonstration.'
              : 'Supervision de la machine qui exécute le backend Atlas.'
          }}
        </p>
      </div>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="!metrics && loading" role="status">
      Chargement des métriques du serveur…
    </p>
    <p v-if="metrics" class="freshness" role="status">
      {{ error ? 'Données anciennes' : 'Dernière mesure' }} :
      {{ formatDate(metrics.sampledAt) }} · Actualisation toutes les
      {{ refreshSeconds }} secondes
    </p>
    <div v-if="metricAlerts.length" role="alert" class="metric-alerts">
      <p v-for="alert in metricAlerts" :key="alert">{{ alert }}</p>
    </div>
    <div class="summary-grid">
      <section class="pannel">
        <h2>Processeur</h2>
        <strong>{{ percent(metrics?.cpu.usagePercent) }}</strong>
        <p v-if="metrics">{{ metrics.cpu.cores }} cœurs logiques</p>
      </section>
      <section class="pannel">
        <h2>Mémoire RAM</h2>
        <strong>{{ percent(metrics?.memory.usedPercent) }}</strong>
        <p v-if="metrics">
          {{ bytes(metrics.memory.usedBytes) }} utilisés sur
          {{ bytes(metrics.memory.totalBytes) }}
        </p>
      </section>
      <section class="pannel">
        <h2>Stockage</h2>
        <strong>{{ percent(metrics?.disk?.usedPercent) }}</strong
        ><template v-if="metrics?.disk"
          ><progress
            max="100"
            :value="metrics.disk.usedPercent ?? 0"
            aria-label="Occupation du stockage"
          />
          <p>
            {{ bytes(metrics.disk.availableBytes) }} disponibles sur
            {{ bytes(metrics.disk.totalBytes) }}
          </p>
          <p class="disk-path">
            Volume contenant {{ metrics.disk.path }}
          </p></template
        >
      </section>
      <section class="pannel">
        <h2>Fonctionnement</h2>
        <strong class="uptime">{{
          metrics ? uptime(metrics.server.uptimeSeconds) : 'Indisponible'
        }}</strong>
        <p v-if="metrics">
          {{ metrics.server.hostname }} · {{ metrics.server.platform }}
        </p>
      </section>
    </div>
    <div class="charts-grid">
      <section class="pannel">
        <h2>Utilisation CPU</h2>
        <ClientOnly
          ><MetricLineChart
            :points="cpuHistory"
            label="CPU"
            :color="String(preferences.accent)"
          /><template #fallback>Chargement du graphique…</template></ClientOnly
        >
      </section>
      <section class="pannel">
        <h2>Utilisation RAM</h2>
        <ClientOnly
          ><MetricLineChart
            :points="memoryHistory"
            label="RAM"
            color="#38bdf8"
          /><template #fallback>Chargement du graphique…</template></ClientOnly
        >
      </section>
    </div>
    <p class="freshness">
      Historique de cette session : {{ historyMinutes }} minutes.
    </p>
    <section
      v-if="metrics && preferences.showInterfaces"
      class="pannel network-panel"
    >
      <h2>Interfaces IPv4 du serveur</h2>
      <ul v-if="metrics.interfaces.length">
        <li
          v-for="network in metrics.interfaces"
          :key="network.name + network.address"
        >
          {{ network.name }} — {{ network.address }}
        </li>
      </ul>
      <p v-else>Aucune interface IPv4 disponible.</p>
    </section>
    <section v-if="preferences.showLastScan" class="pannel network-panel">
      <h2>Dernier scan réseau de cette session</h2>
      <p v-if="lastScan">
        {{ lastScan.deviceCount }} appareil(s) détecté(s) sur
        {{ lastScan.network }} · {{ formatDate(lastScan.scannedAt) }}
      </p>
      <p v-else>
        Aucun scan effectué pendant cette session. Lance un scan depuis la page
        LAN.
      </p>
    </section>
    <nav class="quick-actions" aria-label="Actions rapides">
      <NuxtLink to="/lan">Scanner le réseau</NuxtLink
      ><NuxtLink to="/terminal">Ouvrir le terminal</NuxtLink
      ><NuxtLink to="/">Gérer les caméras</NuxtLink>
    </nav>
  </div>
</template>
<style scoped>
.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.dashboard-header h1 {
  margin-top: 0;
}
.dashboard-header p,
.freshness,
.pannel p {
  color: #a6b0bd;
}
.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 20px;
  margin: 24px 0;
}
.charts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
  gap: 20px;
}
.pannel {
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 22px;
  overflow-wrap: anywhere;
}
.pannel h2 {
  font-size: 17px;
  margin: 0 0 20px;
}
.pannel strong {
  font-size: 30px;
  color: var(--atlas-accent, #00ff78);
}
.pannel .uptime {
  font-size: 23px;
}
progress {
  width: 100%;
  margin-top: 15px;
  accent-color: var(--atlas-accent, #00ff78);
}
.disk-path {
  font-size: 12px;
}
.network-panel {
  margin-top: 24px;
}
.network-panel li {
  margin-bottom: 8px;
}
.quick-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 24px;
}
.quick-actions a {
  color: var(--atlas-accent, #00ff78);
  border: 1px solid
    color-mix(in srgb, var(--atlas-accent, #00ff78) 25%, transparent);
  background: color-mix(in srgb, var(--atlas-accent, #00ff78) 6%, transparent);
  border-radius: 12px;
  padding: 12px 16px;
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}
a:focus-visible {
  outline: 2px solid var(--atlas-accent, #00ff78);
  outline-offset: 3px;
}
.error {
  color: #ffb4a8;
}
</style>
