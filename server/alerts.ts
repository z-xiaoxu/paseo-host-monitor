import {
  type Thresholds,
  type Host,
  type Level,
  type LogEntry,
  type Sample,
  diskPercent,
  size,
} from "../shared/monitor";

export function alerts(host: Host, emit: (e: LogEntry) => void) {
  const recent: Pick<Sample, "at" | "available">[] = [];
  let lowSince: number | undefined;
  let lastConfig: Thresholds | undefined;
  let busySince: number | undefined;
  let previous = new Map<string, Level>();

  function clearWindow() {
    lowSince = busySince = undefined;
    recent.length = 0;
  }

  return {
    reset() {
      clearWindow();
      previous.clear();
      host.level = "ok";
      host.issues = [];
    },
    lost(at: number, text: string) {
      if (previous.has("采集")) return;
      clearWindow();
      // Missing samples say nothing about recovery of earlier alarms.
      previous.set("采集", "critical");
      host.level = "critical";
      host.issues = ["采集失联"];
      emit({ at, level: "critical", text });
    },
    check(s: Sample, config: Thresholds) {
      if (lastConfig?.warn !== config.warn) lowSince = undefined;
      if (lastConfig?.cpu !== config.cpu) busySince = undefined;
      lastConfig = config;
      const current = new Map<string, Level>();
      const changes: string[] = [];
      host.issues = [];
      function issue(name: string, level: Level, text: string) {
        current.set(name, level);
        host.issues.push(text);
        if (!previous.has(name) || (previous.get(name) === "warn" && level === "critical"))
          changes.push(text);
      }
      const { at, pressure, available, memory, cpu } = s;
      if (pressure !== null) {
        if (pressure === 4 || (pressure === 2 && config.pressure === "warning"))
          issue(
            "内存压力",
            pressure === 4 ? "critical" : "warn",
            pressure === 4 ? "内存压力严重" : "内存压力偏高",
          );
      } else {
        const percent = (100 * available) / memory;
        lowSince = percent < config.warn ? (lowSince ?? at) : undefined;
        if (
          percent < config.critical ||
          (lowSince !== undefined && at - lowSince >= config.memorySeconds * 1000)
        ) {
          issue(
            "可用内存",
            percent < config.critical ? "critical" : "warn",
            "可用内存仅 " + size(available),
          );
        }
      }
      while (recent.length && recent[0].at < at - 120000) recent.shift();
      recent.push({ at, available });
      const delta = Math.max(...recent.map((r) => r.available)) - available;
      if ((100 * delta) / memory >= config.drop)
        issue("内存消耗速度", "warn", "2 分钟内可用内存下降 " + size(delta));
      busySince = cpu !== null && cpu >= config.cpu ? (busySince ?? at) : undefined;
      if (busySince !== undefined && at - busySince >= config.cpuSeconds * 1000)
        issue("CPU", "warn", "CPU 持续 " + config.cpuSeconds + " 秒 ≥ " + config.cpu + "%");
      if (100 - diskPercent(s) < config.disk) issue("磁盘", "warn", "主目录磁盘剩余 " + size(s.free));
      const recovered = [...previous.keys()].filter((name) => !current.has(name));
      if (recovered.length) changes.push(recovered.join("、") + "已恢复");
      host.level = [...current.values()].includes("critical")
        ? "critical"
        : current.size
          ? "warn"
          : "ok";
      previous = current;
      if (changes.length) emit({ at, level: host.level, text: changes.join(" · ") });
    },
  };
}
