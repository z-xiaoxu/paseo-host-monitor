import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import type { RpcOutput } from "@getpaseo/plugin";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { history, ranges, type Host } from "../shared/monitor";
import { Label, Chip, pct, clock, tone, type Theme } from "./common";
import { useMonitorText } from "./i18n";

type History = RpcOutput<typeof history>;
type Point = History["points"][number];
type Selection = { at: number | null; select: (at: number | null) => void };

function Chart({
  theme,
  data,
  metric,
  at,
  select,
}: Selection & {
  theme: Theme;
  data: History;
  metric: "memory" | "cpu";
}) {
  const { t } = useMonitorText();
  const [width, setWidth] = useState(0);
  const c = theme.colors,
    color = metric === "cpu" ? c.accent : c.statusSuccess;
  const count = Math.max(1, Math.min(100, Math.floor(width / 5)));
  const cells: (Point | null)[] = Array(count).fill(null);
  const index = (time: number) =>
    Math.min(count - 1, Math.floor(((time - data.from) * count) / (data.to - data.from)));
  let peak: Point | null = null;
  for (const p of data.points) {
    const value = p[metric];
    if (value === null) continue;
    const i = index(p.at);
    if (value > (cells[i]?.[metric] ?? -1)) cells[i] = p;
    if (value > (peak?.[metric] ?? -1)) peak = p;
  }
  return (
    <View style={{ flex: 1, gap: 8, minWidth: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Label theme={theme} bold>
          {metric === "cpu" ? "CPU" : t("memory")}
        </Label>
        {peak && (
          <Pressable accessibilityRole="button" onPress={() => select(peak!.at)}>
            <Label theme={theme} color={color} muted>
              {t("peak")} {pct(peak[metric])} · {clock(peak.at)}
            </Label>
          </Pressable>
        )}
      </View>
      <View
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{
          height: 92,
          flexDirection: "row",
          alignItems: "flex-end",
          backgroundColor: c.surface1,
          borderRadius: 6,
          overflow: "hidden",
        }}
      >
        {[25, 50, 75].map((n) => (
          <View
            key={n}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: (n + "%") as `${number}%`,
              height: 1,
              backgroundColor: c.border,
            }}
          />
        ))}
        {cells.map((p, i) => (
          <Pressable
            key={i}
            disabled={!p}
            onPress={() => p && select(p.at)}
            accessibilityRole="button"
            accessibilityLabel={p ? clock(p.at) + " " + pct(p[metric]) : t("noSample")}
            style={{
              flex: 1,
              height: "100%",
              justifyContent: "flex-end",
              paddingHorizontal: 0.5,
              backgroundColor: at !== null && index(at) === i ? c.surface2 : undefined,
            }}
          >
            {p && (
              <View
                style={{
                  borderRadius: 2,
                  minHeight: 2,
                  height: (p[metric] + "%") as `${number}%`,
                  backgroundColor: at !== null && index(at) === i ? c.statusWarning : color,
                }}
              />
            )}
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Label theme={theme} muted>
          {clock(data.from).slice(0, 5)}
        </Label>
        <Label theme={theme} muted>
          {clock(data.to).slice(0, 5)}
        </Label>
      </View>
    </View>
  );
}

export function Trend({
  theme,
  host,
  compact,
  at,
  select,
}: Selection & {
  theme: Theme;
  host: Host;
  compact: boolean;
}) {
  const { t } = useMonitorText();
  const [minutes, setMinutes] = useState<(typeof ranges)[number]>(15);
  const [all, setAll] = useState(false);
  const load = useRpc(history);
  const result = useQuery({
    queryKey: ["trend", host.id, minutes],
    queryFn: () => load({ host: host.id, minutes }),
    refetchInterval: 15000,
    retry: false,
  });
  const data = result.data;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {ranges.map((m) => (
          <Chip
            key={m}
            theme={theme}
            active={minutes === m}
            press={() => {
              setMinutes(m);
              select(null);
              setAll(false);
            }}
          >
            {m === 15 ? t("minutes") : t("hours", { hours: m / 60 })}
          </Chip>
        ))}
      </View>
      {result.error && (
        <Label theme={theme} color={theme.colors.statusDanger}>
          {result.error.message}
        </Label>
      )}
      {result.isPending && (
        <Label theme={theme} muted>
          {t("loadingHistory")}
        </Label>
      )}
      {data && (
        <>
          <View style={{ flexDirection: compact ? "column" : "row", gap: 18 }}>
            <Chart theme={theme} data={data} metric="memory" at={at} select={select} />
            <Chart theme={theme} data={data} metric="cpu" at={at} select={select} />
          </View>
          <Label theme={theme} muted>
            {t("hint")}
          </Label>
          {data.events.length > 0 && (
            <View style={{ gap: 8 }}>
              <Label theme={theme} bold>
                {t("events")}
              </Label>
              {data.events.slice(0, all ? undefined : 3).map((e) => (
                <View key={e.at} style={{ flexDirection: "row", gap: 12 }}>
                  <Label theme={theme} muted>
                    {clock(e.at)}
                  </Label>
                  <Label theme={theme} color={tone(theme, e.level)}>
                    {e.text}
                  </Label>
                </View>
              ))}
              {data.events.length > 3 && (
                <Pressable onPress={() => setAll(!all)}>
                  <Label theme={theme} color={theme.colors.accent}>
                    {all ? t("less") : t("more", { total: data.events.length })}
                  </Label>
                </Pressable>
              )}
            </View>
          )}
        </>
      )}
    </View>
  );
}
