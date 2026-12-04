export type Metrics = {
  sampledAt: string
  server: {
    hostname: string
    platform: string
    release: string
    uptimeSeconds: number
  }
  cpu: { usagePercent: number | null; cores: number; model: string }
  memory: { totalBytes: number; usedBytes: number; usedPercent: number | null }
  disk: {
    path: string
    totalBytes: number
    usedBytes: number
    availableBytes: number
    usedPercent: number | null
  } | null
  interfaces: { name: string; address: string }[]
}
export type MetricPoint = { time: string; value: number | null }
