import { cpuUsage, MetricsService } from './metrics.service';
import type { CpuInfo } from 'node:os';
import { ConfigService } from '@nestjs/config';
const cpu = (user: number, idle: number): CpuInfo => ({
  model: 'test',
  speed: 1000,
  times: { user, idle, nice: 0, sys: 0, irq: 0 },
});
describe('MetricsService', () => {
  it('mesure les différences CPU et refuse les échantillons incomparables', () => {
    expect(cpuUsage([cpu(100, 100)], [cpu(125, 175)])).toBe(25);
    expect(cpuUsage([cpu(100, 100)], [cpu(100, 100)])).toBeNull();
    expect(cpuUsage([], [])).toBeNull();
    expect(cpuUsage([cpu(0, 0)], [])).toBeNull();
  });
  it('partage la collecte et conserve les métriques si le volume est inaccessible', async () => {
    const service = new MetricsService(
      new ConfigService({
        METRICS_DISK_PATH: '/atlas-nonexistent-volume-for-test',
      }),
    );
    const first = service.getMetrics();
    expect(service.getMetrics()).toBe(first);
    const result = await first;
    expect(result.disk).toBeNull();
    expect(result.memory.totalBytes).toBeGreaterThan(0);
    expect(result.server.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(Date.parse(result.sampledAt))).toBe(true);
  });
});
