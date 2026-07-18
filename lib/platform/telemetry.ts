/**
 * Phase 5 Task P5.2: 指标采集抽象
 * 提供 HTTP 延迟、错误率、连接池、Redis、任务队列等指标的采集接口。
 * 生产环境可接入 Prometheus / OpenTelemetry。
 */
export type MetricType = "counter" | "gauge" | "histogram";

export type MetricSample = {
  name: string;
  type: MetricType;
  value: number;
  labels?: Record<string, string>;
  timestamp: number;
};

type MetricEntry = {
  type: MetricType;
  value: number;
  labels?: Record<string, string>;
};

const metrics = new Map<string, MetricEntry[]>();
const MAX_SAMPLES_PER_METRIC = 1000;

function recordMetric(name: string, type: MetricType, value: number, labels?: Record<string, string>): void {
  const key = `${name}:${JSON.stringify(labels ?? {})}`;
  let entries = metrics.get(key);
  if (!entries) {
    entries = [];
    metrics.set(key, entries);
  }
  if (type === "counter") {
    const last = entries[entries.length - 1];
    entries.push({ type, value: (last?.value ?? 0) + value, labels });
  } else {
    entries.push({ type, value, labels });
  }
  if (entries.length > MAX_SAMPLES_PER_METRIC) {
    entries.shift();
  }
}

export function incrementCounter(name: string, value = 1, labels?: Record<string, string>): void {
  recordMetric(name, "counter", value, labels);
}

export function setGauge(name: string, value: number, labels?: Record<string, string>): void {
  recordMetric(name, "gauge", value, labels);
}

export function observeHistogram(name: string, value: number, labels?: Record<string, string>): void {
  recordMetric(name, "histogram", value, labels);
}

/** 导出当前所有指标快照 */
export function getMetricsSnapshot(): MetricSample[] {
  const samples: MetricSample[] = [];
  const now = Date.now();
  for (const [key, entries] of metrics) {
    const last = entries[entries.length - 1];
    if (!last) continue;
    const [name] = key.split(":{");
    samples.push({
      name,
      type: last.type,
      value: last.value,
      labels: last.labels,
      timestamp: now,
    });
  }
  return samples;
}

/** 清除所有指标（测试用） */
export function resetMetrics(): void {
  metrics.clear();
}
