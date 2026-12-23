import type { PluginServerContext, PluginSettingsState } from "@getpaseo/plugin/server";
import type { SubscriptionEvent } from "@getpaseo/plugin";
import {
  type Host,
  type Config,
  type LogEntry,
  settings,
  hostId,
  defaults,
  history,
  snapshot,
  live,
  size,
} from "./shared/monitor";
import { alerts } from "./server/alerts";
import { openStore } from "./server/store";
import { startSampler } from "./server/sampler";

export default function contribute(server: PluginServerContext) {
  const store = openStore();
  const preferences = server.registerSettings(settings);
  type State = SubscriptionEvent<typeof live>;
  const state: State = { hosts: [], seconds: 5, error: null };
  const listeners = new Set<(v: State) => Promise<void>>();
  const publish = () => {
    for (const push of listeners) void push(state).catch((e) => console.error("资源订阅失败", e));
  };
  const updateAlarms: (() => void)[] = [];
  const stops: (() => void)[] = [];
  function stop() {
    updateAlarms.length = 0;
    for (const close of stops.splice(0)) close();
  }

  function monitor(alias: string | null, cfg: Config) {
    const id = hostId(alias);
    const host: Host = {
      id,
      enabled: !cfg.mutedHosts.includes(id),
      name: alias ?? "本机 Mac",
      last: null,
      level: "ok",
      issues: [],
      error: null,
    };
    state.hosts.push(host);
    const start = Date.now();
    function notify(e: LogEntry) {
      store.event(host.id, e);
      const top = host.last?.processes[0];
      const extra =
        top && e.level !== "ok" && e.at === host.last?.at
          ? " · 内存最高 " + top.name + " " + size(top.rss)
          : "";
      void server.notifications
        .send({
          title: host.name + " · " + { ok: "已恢复", warn: "资源预警", critical: "紧急告警" }[e.level],
          body: e.text + extra,
          key: host.id + ":" + e.level + ":" + e.text,
          open: { type: "screen", screenId: "resources", params: { id: host.id } },
        })
        .then((r) => {
          if (r.status !== "sent") console.info("通知未送达", host.id, r.status);
        })
        .catch((e) => console.error("发送通知失败", e));
    }
    let limits = cfg.limits[id] ?? defaults;
    const alarm = alerts(host, notify);
    updateAlarms.push(() => {
      limits = cfg.limits[id] ?? defaults;
      const enabled = !cfg.mutedHosts.includes(id);
      if (host.enabled && !enabled) alarm.reset();
      host.enabled = enabled;
    });
    stops.push(
      startSampler(
        alias,
        cfg.seconds,
        (s) => {
          store.save(host.id, s);
          host.last = s;
          host.error = null;
          if (host.enabled) alarm.check(s, limits);
          publish();
        },
        (message) => {
          host.error = message;
          console.error(host.id, message);
          publish();
        },
      ),
    );
    const watch = setInterval(() => {
      const now = Date.now();
      if (now - (host.last?.at ?? start) >= limits.offlineSeconds * 1000) {
        const message = "超过 " + limits.offlineSeconds + " 秒未收到采样";
        host.error ??= message;
        if (host.enabled) alarm.lost(now, message);
        publish();
      }
    }, 5000);
    stops.push(() => clearInterval(watch));
  }
  let collectors: Config | undefined;
  function configure(s: PluginSettingsState<typeof settings.schema>) {
    if (s.status === "invalid") {
      stop();
      collectors = undefined;
      state.hosts = [];
      state.error = s.error;
    } else {
      const cfg = s.values;
      state.error = null;
      // Only a host/interval change needs to restart a sampler and its SSH stream.
      if (
        !collectors ||
        cfg.seconds !== collectors.seconds ||
        cfg.hosts.join() !== collectors.hosts.join()
      ) {
        stop();
        state.hosts = [];
        state.seconds = cfg.seconds;
        collectors = { ...cfg };
        monitor(null, collectors);
        for (const alias of new Set(cfg.hosts)) monitor(alias, collectors);
      } else {
        Object.assign(collectors, cfg);
        for (const update of updateAlarms) update();
      }
    }
    publish();
  }
  server.handle(live, async (_, { push }) => {
    listeners.add(push);
    await push(state);
    return () => {
      listeners.delete(push);
    };
  });
  server.handle(history, ({ host, minutes }) => store.history(host, minutes));
  server.handle(snapshot, ({ host, at }) => store.read(host, at));
  let closed = false;
  void preferences
    .read()
    .then((s) => {
      if (!closed) configure(s);
    })
    .catch((e) => {
      state.error = String(e);
      console.error("读取监控设置失败", e);
      publish();
    });
  const unsubscribe = preferences.subscribe(configure);
  const purge = setInterval(store.purge, 60000);
  return () => {
    closed = true;
    unsubscribe();
    stop();
    clearInterval(purge);
    store.close();
  };
}
