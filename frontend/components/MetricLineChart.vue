<script setup lang="ts">
import {
  Chart as ChartJS,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { Line } from 'vue-chartjs'
import type { ChartOptions } from 'chart.js'
import type { MetricPoint } from '~/types/metrics'
ChartJS.register(
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
)
const { formatDate } = useAtlasSettings()
const props = defineProps<{
  points: MetricPoint[]
  label: string
  color: string
}>()
const data = computed(() => ({
  labels: props.points.map((point) => formatDate(point.time)),
  datasets: [
    {
      label: props.label,
      data: props.points.map((point) => point.value),
      borderColor: props.color,
      backgroundColor: props.color + '20',
      fill: true,
      pointRadius: 0,
      pointHitRadius: 12,
      spanGaps: false,
      tension: 0.1,
    },
  ],
}))
const options: ChartOptions<'line'> = {
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (item) =>
          `${item.dataset.label} : ${item.parsed.y?.toFixed(1)} %`,
      },
    },
  },
  scales: {
    x: {
      ticks: { color: '#94a3b8', maxTicksLimit: 6 },
      grid: { display: false },
    },
    y: {
      min: 0,
      max: 100,
      ticks: { color: '#94a3b8', callback: (value) => `${value} %` },
      grid: { color: '#ffffff10' },
    },
  },
}
</script>
<template>
  <div class="metric-chart">
    <Line
      :data="data"
      :options="options"
      role="img"
      :aria-label="label + ' au fil du temps'"
    />
  </div>
</template>
<style scoped>
.metric-chart {
  position: relative;
  min-width: 0;
  height: 260px;
}
</style>
