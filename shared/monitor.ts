import { defineRpc, defineSettings, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const aliasPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
export const thresholds = z
  .object({
    pressure: z.enum(["warning", "critical"]).default("warning"),
    warn: z.int().min(1).max(99).default(20),
    critical: z.int().min(1).max(99).default(10),
    memorySeconds: z.int().min(1).max(3600).default(30),
    drop: z.int().min(1).max(100).default(30),
    cpu: z.int().min(1).max(100).default(90),
    cpuSeconds: z.int().min(1).max(3600).default(60),
    disk: z.int().min(1).max(99).default(10),
    offlineSeconds: z.int().min(20).max(3600).default(30),
  })
  .refine((v) => v.warn > v.critical, "可用内存预警线必须高于紧急线");
export type Thresholds = z.infer<typeof thresholds>;
export const defaults = thresholds.parse({});
export const config = z.object({
  hosts: z.array(z.string().regex(aliasPattern)).default([]),
  seconds: z.union([z.literal(5), z.literal(10), z.literal(15)]).default(5),
  mutedHosts: z.array(z.string()).default([]),
  limits: z.record(z.string(), thresholds).default({}),
});
export type Config = z.infer<typeof config>;
export function hostId(alias: string | null) {
  return alias === null ? "local" : "ssh:" + alias;
}
export function toggleAlerts(muted: string[], id: string, enabled: boolean) {
  return enabled ? muted.filter((key) => key !== id) : [...muted, id];
}
export const settings = defineSettings({
  id: "monitor",
  scope: "host",
  version: 3,
  schema: config,
  migrate(values, version) {
    const saved = config.parse(values);
    const ids = [null, ...saved.hosts].map(hostId);
    if (version === 1 && !z.object({ notify: z.boolean() }).parse(values).notify)
      saved.mutedHosts = ids;
    const previous = thresholds.parse(values);
    saved.limits = Object.fromEntries(ids.map((id) => [id, previous]));
    return saved;
  },
});

const usage = z.object({ cpu: z.number().nullable(), rss: z.number() });
const proc = usage.extend({
  pid: z.number(),
  parent: z.number(),
  name: z.string(),
  agent: z.string().nullable(),
});
export type ProcessRow = z.infer<typeof proc>;
export const payload = z.object({
  platform: z.enum(["macOS", "Linux"]),
  cores: z.number(),
  cpu: z.number().nullable(),
  memory: z.number(),
  available: z.number(),
  pressure: z.union([z.literal(1), z.literal(2), z.literal(4)]).nullable(),
  swap: z.number(),
  swapTotal: z.number(),
  free: z.number(),
  disk: z.number(),
  rx: z.number().nullable(),
  tx: z.number().nullable(),
  processes: z.array(proc),
  agents: z.array(
    usage.extend({
      id: z.string(),
      count: z.number(),
      root: z.string(),
      top: z.array(proc),
    }),
  ),
});
const sample = payload.extend({ at: z.number() });
export type Sample = z.infer<typeof sample>;
const level = z.enum(["ok", "warn", "critical"]);
export type Level = z.infer<typeof level>;
const event = z.object({ at: z.number(), level, text: z.string() });
export type LogEntry = z.infer<typeof event>;
const host = z.object({
  enabled: z.boolean(),
  id: z.string(),
  name: z.string(),
  level,
  issues: z.array(z.string()),
  error: z.string().nullable(),
  last: sample.nullable(),
});
export type Host = z.infer<typeof host>;
export const live = defineSubscription({
  name: "monitor.live",
  input: z.object({}),
  event: z.object({
    hosts: z.array(host),
    error: z.string().nullable(),
    seconds: z.number(),
  }),
});
export const ranges = [15, 60, 360, 1440] as const;
export const history = defineRpc({
  name: "monitor.history",
  input: z.object({ host: z.string(), minutes: z.union(ranges.map((v) => z.literal(v))) }),
  output: z.object({
    from: z.number(),
    to: z.number(),
    points: z.array(z.object({ at: z.number(), cpu: z.number().nullable(), memory: z.number() })),
    events: z.array(event),
  }),
});
export const snapshot = defineRpc({
  name: "monitor.snapshot",
  input: z.object({ host: z.string(), at: z.int() }),
  output: sample.nullable(),
});

export function memoryPercent(s: Sample) {
  return 100 * (1 - s.available / s.memory);
}
export function diskPercent(s: Sample) {
  return 100 * (1 - s.free / s.disk);
}
export function size(bytes: number) {
  if (bytes >= 2 ** 30) return (bytes / 2 ** 30).toFixed(1) + " GiB";
  if (bytes >= 2 ** 20) return (bytes / 2 ** 20).toFixed(0) + " MiB";
  return (bytes / 1024).toFixed(0) + " KiB";
}
