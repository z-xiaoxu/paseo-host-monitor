import type { SubscriptionEvent } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { live } from "../shared/monitor";

type Snapshot =
  | { status: "connecting" }
  | { status: "reconnecting"; reason?: string }
  | { status: "live"; data: SubscriptionEvent<typeof live> };

// One stream per plugin instance, shared by the sidebar, popover and dashboard.
export function createMonitor(client: PluginClientContext) {
  const listeners = new Set<() => void>();
  let snapshot: Snapshot = { status: "connecting" };
  let stop: (() => void) | undefined;

  function publish(next: Snapshot) {
    snapshot = next;
    for (const notify of listeners) notify();
  }

  function connect() {
    const controller = new AbortController();
    const { signal } = controller;
    stop = () => controller.abort();

    // Paseo handles transport reconnects. A closed subscription or a rejected
    // setup is terminal, so only then do we replace it.
    function reconnect(error?: unknown) {
      if (signal.aborted) return;
      controller.abort();
      const timer = setTimeout(connect, 5000);
      stop = () => clearTimeout(timer);
      const reason = error instanceof Error ? error.message : error == null ? undefined : String(error);
      publish({ status: "reconnecting", reason });
    }

    try {
      const handle = client.subscribe(
        live,
        {},
        (data) => {
          if (!signal.aborted) publish({ status: "live", data });
        },
        { signal, onClosed: ({ error }) => reconnect(error) },
      );
      void handle.ready.catch(reconnect);
    } catch (error) {
      reconnect(error);
    }
  }

  function dispose() {
    stop?.();
    stop = undefined;
    snapshot = { status: "connecting" };
    listeners.clear();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(notify: () => void) {
      listeners.add(notify);
      if (listeners.size === 1) connect();
      return () => {
        listeners.delete(notify);
        if (!listeners.size) dispose();
      };
    },
    dispose,
  };
}

export type Monitor = ReturnType<typeof createMonitor>;
