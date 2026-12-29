import { useAgent, useAgents, useRpc, type PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import {
  type Host,
  type Sample,
  type ProcessRow,
  size,
  snapshot,
  memoryPercent,
  diskPercent,
} from "../shared/monitor";
import {
  WarningSwitch,
  Label,
  Chip,
  pct,
  clock,
  pressure,
  tone,
  status,
  useMonitor,
  type Theme,
} from "./common";
import { ThresholdPanel } from "./Thresholds";
import { Trend } from "./Trend";
import { useMonitorText } from "./i18n";
import type { Monitor } from "./monitor";

function Metrics({ theme, s }: { theme: Theme; s: Sample }) {
  const { t } = useMonitorText();
  const c = theme.colors;
  const used = size(s.memory - s.available);
  const cards = [
    [
      t("memory") + " · " + pressure(s, t),
      pct(memoryPercent(s)),
      (s.pressure !== null ? t("estimated", { size: used }) : used) + " / " + size(s.memory),
    ],
    ["CPU", pct(s.cpu), s.platform + " · " + t("cores", { count: s.cores })],
    [t("homeDisk"), pct(diskPercent(s)), t("free", { size: size(s.free) })],
    ["Swap", size(s.swap), s.swapTotal > 0 ? t("total", { size: size(s.swapTotal) }) : t("disabled")],
    [
      t("network"),
      s.rx === null ? "—" : size(s.rx) + "/s",
      s.tx === null ? "—" : "↑ " + size(s.tx) + "/s",
    ],
  ];
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {cards.map(([name, value, hint]) => (
        <View
          key={name}
          style={{
            flexGrow: 1,
            flexBasis: 144,
            borderRadius: 12,
            backgroundColor: c.surface1,
            padding: 14,
            gap: 6,
          }}
        >
          <Label theme={theme} muted>
            {name}
          </Label>
          <Label theme={theme} big bold>
            {value}
          </Label>
          <Label theme={theme} muted>
            {hint}
          </Label>
        </View>
      ))}
    </View>
  );
}

function AgentTitle({ theme, id, root }: { theme: Theme; id: string; root: string }) {
  const [ref] = useAgents({ where: (a) => a.id === id });
  const name = useAgent(ref ?? id, (a) => a.provider + (a.title ? " · " + a.title : ""));
  return (
    <Label theme={theme} bold lines={2}>
      {name ?? root} · {id.slice(0, 8)}
    </Label>
  );
}
function UsageRow({
  theme,
  title,
  info,
  row,
}: {
  theme: Theme;
  title: React.ReactNode;
  info: string;
  row: Pick<ProcessRow, "cpu" | "rss">;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
      }}
    >
      <View style={{ flex: 1, gap: 4 }}>
        {title}
        <Label theme={theme} muted lines={2}>
          {info}
        </Label>
      </View>
      <View style={{ width: 78, alignItems: "flex-end" }}>
        <Label theme={theme}>{size(row.rss)}</Label>
      </View>
      <View style={{ width: 54, alignItems: "flex-end" }}>
        <Label theme={theme}>{pct(row.cpu)}</Label>
      </View>
    </View>
  );
}

function Ranking({ theme, s }: { theme: Theme; s: Sample }) {
  const { t } = useMonitorText();
  const [sort, setSort] = useState<"cpu" | "rss">("rss");
  const compare = (a: Pick<ProcessRow, "cpu" | "rss">, b: Pick<ProcessRow, "cpu" | "rss">) =>
    (b[sort] ?? -1) - (a[sort] ?? -1);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Label theme={theme} bold big>
            {t("agents")}
          </Label>
        </View>
        <Chip theme={theme} active={sort === "rss"} press={() => setSort("rss")}>
          {t("memory")} ↓
        </Chip>
        <Chip theme={theme} active={sort === "cpu"} press={() => setSort("cpu")}>
          CPU ↓
        </Chip>
      </View>
      {s.agents.length === 0 && (
        <Label theme={theme} muted>
          {t("noAgents")}
        </Label>
      )}
      <View>
        {[...s.agents].sort(compare).map((a) => (
          <UsageRow
            key={a.id}
            theme={theme}
            row={a}
            title={<AgentTitle theme={theme} id={a.id} root={a.root} />}
            info={
              t("processes", { count: a.count }) +
              " · " +
              a.top.map((r) => r.name + " " + size(r.rss)).join(" · ")
            }
          />
        ))}
      </View>
      <Label theme={theme} bold big>
        {t("top")}
      </Label>
      <View>
        {[...s.processes]
          .sort(compare)
          .slice(0, 10)
          .map((p) => (
            <UsageRow
              theme={theme}
              row={p}
              key={p.pid}
              title={
                <Label theme={theme} bold lines={1}>
                  {p.name}
                </Label>
              }
              info={
                "PID " +
                p.pid +
                "  /  PPID " +
                p.parent +
                "  ·  " +
                (p.agent ? p.agent.slice(0, 8) : t("unassigned"))
              }
            />
          ))}
      </View>
      <Label theme={theme} muted>
        {t("note")}
      </Label>
    </View>
  );
}

function Detail({ theme, host, compact }: { theme: Theme; host: Host; compact: boolean }) {
  const { t } = useMonitorText();
  const [at, select] = useState<number | null>(null);
  const load = useRpc(snapshot);
  const past = useQuery({
    queryKey: ["snapshot", host.id, at],
    queryFn: () => load({ host: host.id, at: at! }),
    enabled: at !== null,
    retry: false,
    staleTime: Infinity,
  });
  const shown = at === null ? host.last : past.data;
  return (
    <>
      <View style={{ gap: 5 }}>
        <Label theme={theme} color={tone(theme, host.error ? "critical" : host.level)} bold>
          {status(host, t)}
          {host.last ? " · " + t("last") + " " + clock(host.last.at) : ""}
        </Label>
        {(host.error || host.issues.length > 0) && (
          <Label theme={theme} color={theme.colors.statusWarning}>
            {host.error || host.issues.join(" · ")}
          </Label>
        )}
      </View>
      <ThresholdPanel theme={theme} host={host} />
      <Trend theme={theme} host={host} compact={compact} at={at} select={select} />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Label theme={theme} bold big>
          {at !== null ? t("snapshot") + " · " + clock(at) : host.error ? t("last") : t("live")}
        </Label>
        {at !== null && (
          <Chip theme={theme} active press={() => select(null)}>
            {t("back")}
          </Chip>
        )}
      </View>
      {shown ? (
        <>
          <Metrics theme={theme} s={shown} />
          <Ranking theme={theme} s={shown} />
        </>
      ) : (
        <Label theme={theme} muted>
          {past.error?.message ?? (at !== null && past.data === null ? t("expired") : t("waiting"))}
        </Label>
      )}
    </>
  );
}

export function Dashboard({
  theme,
  layout,
  params,
  openScreen,
  monitor,
}: PluginScreenProps & { monitor: Monitor }) {
  const { t } = useMonitorText();
  const { hosts, error, seconds, connection } = useMonitor(monitor);
  const host = hosts.find((h) => h.id === params.id) ?? hosts[0];
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
      contentContainerStyle={{ padding: layout.compact ? 14 : 26 }}
    >
      <View style={{ gap: 18, width: "100%", maxWidth: 1120, alignSelf: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {hosts.map((h) => (
            <Chip
              key={h.id}
              theme={theme}
              active={h.id === host?.id}
              press={() => openScreen({ screenId: "resources", params: { id: h.id } })}
            >
              {h.name}
            </Chip>
          ))}
          <Label theme={theme} muted>
            {seconds ? t("interval", { seconds }) : connection}
          </Label>
          <View style={{ marginLeft: "auto" }}>
            {host && <WarningSwitch theme={theme} host={host} />}
          </View>
        </View>
        {error && (
          <Label theme={theme} color={theme.colors.statusDanger}>
            {error}
          </Label>
        )}
        {host && <Detail key={host.id} theme={theme} host={host} compact={layout.compact} />}
      </View>
    </ScrollView>
  );
}
