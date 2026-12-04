import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as os from 'node:os';
import { statfs } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

export function cpuUsage(
  before: os.CpuInfo[],
  after: os.CpuInfo[],
): number | null {
  if (!before.length || before.length !== after.length) return null;
  let total = 0;
  let idle = 0;
  for (let index = 0; index < before.length; index++) {
    const first = before[index].times;
    const last = after[index].times;
    for (const key of ['user', 'nice', 'sys', 'idle', 'irq'] as const)
      total += last[key] - first[key];
    idle += last.idle - first.idle;
  }
  return total > 0
    ? Math.round(Math.max(0, Math.min(100, (1 - idle / total) * 100)) * 10) / 10
    : null;
}

@Injectable()
export class MetricsService {
  private pending?: ReturnType<MetricsService['collect']>;

  constructor(private readonly config: ConfigService) {}

  //on partage la collecte si plusieurs pages demandent les mesures en même temps
  getMetrics() {
    if (!this.pending) {
      this.pending = this.collect().finally(() => {
        this.pending = undefined;
      });
    }
    return this.pending;
  }

  /** Cette fonction mesure la machine qui exécute Nest, sans lancer de commande shell */
  private async collect() {
    const before = os.cpus();
    const diskPath =
      this.config.get<string>('METRICS_DISK_PATH') || process.cwd();
    const diskRequest = statfs(diskPath)
      .then((info) => {
        const total = info.blocks * info.bsize;
        const free = info.bfree * info.bsize;
        return {
          path: diskPath,
          totalBytes: total,
          usedBytes: Math.max(0, total - free),
          availableBytes: info.bavail * info.bsize,
          usedPercent: total > 0 ? ((total - free) / total) * 100 : null,
        };
      })
      .catch(() => null);
    //on compare deux relevés CPU pour obtenir une utilisation actuelle
    await delay(250);
    const after = os.cpus();
    const total = os.totalmem();
    const used = Math.max(0, total - os.freemem());
    return {
      sampledAt: new Date().toISOString(),
      server: {
        hostname: os.hostname(),
        platform: os.platform(),
        release: os.release(),
        uptimeSeconds: os.uptime(),
      },
      cpu: {
        usagePercent: cpuUsage(before, after),
        cores: after.length,
        model: after[0]?.model ?? 'Indisponible',
      },
      memory: {
        totalBytes: total,
        usedBytes: used,
        usedPercent: total > 0 ? (used / total) * 100 : null,
      },
      disk: await diskRequest,
      interfaces: Object.entries(os.networkInterfaces()).flatMap(
        ([name, addresses]) =>
          (addresses ?? [])
            .filter((address) => address.family === 'IPv4' && !address.internal)
            .map((address) => ({ name, address: address.address })),
      ),
    };
  }
}
