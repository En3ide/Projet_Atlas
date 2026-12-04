import type { Metrics, MetricPoint } from '~/types/metrics'
import type { ManagedUser } from '~/utils/admin-users'
import type { NasConfigView, NasFile } from '~/types/nas'
import { rolePermissions } from '~/utils/admin-users'
import { defaultSettings } from '~/utils/settings'

export const presentationInterfaces = [
  {
    name: 'eth0',
    address: '192.0.2.10',
    mac: '02:00:00:00:00:10',
    netmask: '255.255.255.0',
    cidr: '192.0.2.0/24',
  },
  {
    name: 'wlan0',
    address: '198.51.100.10',
    mac: '02:00:00:00:01:10',
    netmask: '255.255.255.0',
    cidr: '198.51.100.0/24',
  },
]
export const presentationDevices = [
  ['1', 'routeur-demo', 'Routeur'],
  ['10', 'atlas-demo', 'Serveur'],
  ['20', 'nas-demo', 'NAS'],
  ['30', 'camera-entree', 'Caméra'],
  ['31', 'camera-jardin', 'Caméra'],
  ['40', 'portable-demo', 'Ordinateur'],
].map(([suffix, hostname, type], index) => ({
  id: 'device-' + index,
  hostname,
  type,
  ipv4: '192.0.2.' + suffix,
  mac: '02:00:00:00:00:' + String(index + 1).padStart(2, '0'),
  vendor: 'Atlas Démo',
  status: 'ONLINE',
}))

/**
 * Cette fonction produit des mesures fictives qui évoluent pendant la présentation
 *
 * @param time La date de la mesure simulée
 * @returns Les mesures utilisées par les cartes et les graphiques
 */
export function presentationMetrics(time = Date.now()): Metrics {
  const step = time / 12_000
  const cpu =
    Math.round((38 + Math.sin(step) * 17 + Math.cos(step / 3) * 8) * 10) / 10
  const memory = Math.round((61 + Math.sin(step / 5) * 6) * 10) / 10
  const total = 16 * 1024 ** 3
  return {
    sampledAt: new Date(time).toISOString(),
    server: {
      hostname: 'atlas-demo',
      platform: 'linux',
      release: '6.8-demo',
      uptimeSeconds: 12 * 86400 + (Math.floor(time / 1000) % 86400),
    },
    cpu: { usagePercent: cpu, cores: 8, model: 'Processeur de démonstration' },
    memory: {
      totalBytes: total,
      usedBytes: Math.round((total * memory) / 100),
      usedPercent: memory,
    },
    disk: {
      path: '/srv/atlas-demo',
      totalBytes: 1024 ** 4,
      usedBytes: Math.round(1024 ** 4 * 0.46),
      availableBytes: Math.round(1024 ** 4 * 0.54),
      usedPercent: 46,
    },
    interfaces: presentationInterfaces.map(({ name, address }) => ({
      name,
      address,
    })),
  }
}
export function presentationHistory(minutes: number, seconds: number) {
  const now = Date.now()
  const count = Math.min(120, Math.floor((minutes * 60) / seconds))
  const cpu: MetricPoint[] = []
  const memory: MetricPoint[] = []
  for (let index = count; index > 0; index--) {
    const metrics = presentationMetrics(now - index * seconds * 1000)
    cpu.push({ time: metrics.sampledAt, value: metrics.cpu.usagePercent })
    memory.push({ time: metrics.sampledAt, value: metrics.memory.usedPercent })
  }
  return { cpu, memory }
}

export function createPresentationState() {
  const users: ManagedUser[] = [
    {
      id: 'presentation-admin',
      name: 'Compte de présentation',
      username: 'demo',
      role: 'admin',
      active: true,
      permissions: rolePermissions('admin'),
    },
    {
      id: 'presentation-operator',
      name: 'Opérateur de démonstration',
      username: 'operateur',
      role: 'operator',
      active: true,
      permissions: rolePermissions('operator'),
    },
    {
      id: 'presentation-viewer',
      name: 'Lecteur de démonstration',
      username: 'lecteur',
      role: 'viewer',
      active: true,
      permissions: rolePermissions('viewer'),
    },
  ]
  const modified = new Date(Date.now() - 3_600_000).toISOString()
  const folders: Record<string, NasFile[]> = {
    '/': [
      { name: 'Documents', type: 'directory', size: 0, modified },
      { name: 'Sauvegardes', type: 'directory', size: 0, modified },
      { name: 'Bienvenue.txt', type: 'file', size: 1024, modified },
    ],
    '/Documents': [
      { name: 'Plan-du-reseau.txt', type: 'file', size: 2400, modified },
      { name: 'Inventaire.txt', type: 'file', size: 1800, modified },
    ],
    '/Sauvegardes': [
      { name: 'atlas-demo.txt', type: 'file', size: 4096, modified },
    ],
  }
  const nas: NasConfigView = {
    host: 'nas.atlas.invalid',
    port: 22,
    username: 'demo',
    rootPath: '/partage',
    fingerprint: 'SHA256:' + 'A'.repeat(43),
    protocol: 'sftp',
    configured: true,
    passwordSaved: true,
  }
  return {
    active: true,
    settings: {
      ...defaultSettings(),
      instanceName: 'Atlas · Démonstration',
      defaultInterface: 'eth0',
      defaultCidr: '192.0.2.0/24',
    },
    cameras: ['Entrée', 'Jardin', 'Garage', 'Terrasse'].map((label, index) => ({
      name: 'demo-camera-' + index,
      label,
      url: 'https://camera.atlas.invalid/' + index + '/live.m3u8',
    })),
    users,
    nas,
    folders,
  }
}
export type PresentationState = ReturnType<typeof createPresentationState>
