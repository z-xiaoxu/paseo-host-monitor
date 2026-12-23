import { useState } from "react";
import type { PluginTheme, SubscriptionEvent } from "@getpaseo/plugin";
import { useSettings, useSubscription } from "@getpaseo/plugin/client";
import { Pressable, Text, View, Switch } from "react-native";
import {
  type Host,
  type Sample,
  type Level,
  live,
  settings,
  toggleAlerts,
  memoryPercent,
  diskPercent,
  size,
} from "../shared/monitor";

export type Theme = PluginTheme;
export function useMonitor() {
  const [data, set] = useState<SubscriptionEvent<typeof live>>();
  const stream = useSubscription(live, {}, set);
  const error =
    stream.status === "error"
      ? stream.error.message
      : stream.status === "closed"
        ? "监控连接已关闭"
        : data?.error;
  return { hosts: data?.hosts ?? [], error, seconds: data?.seconds };
}
export function clock(t: number) {
  const d = new Date(t);
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}
export function tone({ colors: c }: Theme, level: Level) {
  return { ok: c.statusSuccess, warn: c.statusWarning, critical: c.statusDanger }[level];
}
export function pct(v: number | null) {
  return v === null ? "—" : Math.round(v) + "%";
}
export function status(h: Host) {
  if (h.error || h.issues.includes("采集失联")) return "失联";
  if (!h.last) return "连接中";
  return { ok: "在线", warn: "预警", critical: "紧急" }[h.level];
}
export function pressure(s: Sample) {
  if (s.pressure === null) return "可用 " + size(s.available);
  return "压力" + { 1: "正常", 2: "偏高", 4: "严重" }[s.pressure];
}
export function Label({
  theme,
  children,
  muted,
  color,
  bold,
  big,
  lines,
}: {
  theme: Theme;
  children: React.ReactNode;
  muted?: boolean;
  color?: string;
  bold?: boolean;
  big?: boolean;
  lines?: number;
}) {
  const c = theme.colors;
  return (
    <Text
      numberOfLines={lines}
      style={{
        color: color ?? (muted ? c.foregroundMuted : c.foreground),
        fontSize: big
          ? (theme.fontSize?.lg ?? 18)
          : muted
            ? (theme.fontSize?.sm ?? 12)
            : (theme.fontSize?.base ?? 14),
        fontWeight: bold ? "600" : "400",
        fontVariant: ["tabular-nums"],
        flexShrink: 1,
      }}
    >
      {children}
    </Text>
  );
}
export function Chip({
  theme,
  active,
  children,
  press,
}: {
  theme: Theme;
  active?: boolean;
  children: React.ReactNode;
  press: () => void;
}) {
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={press}
      style={({ pressed }) => ({
        backgroundColor: active ? c.accent : pressed ? c.surface2 : c.surface1,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 9,
        maxWidth: "100%",
      })}
    >
      <Label theme={theme} lines={1} bold={active} color={active ? c.accentForeground : c.foreground}>
        {children}
      </Label>
    </Pressable>
  );
}
export function HostCard({ theme, host, press }: { theme: Theme; host: Host; press: () => void }) {
  const s = host.last,
    c = theme.colors;
  const color = tone(theme, host.error ? "critical" : host.level);
  function bar(name: string, value: number | null, hint: string) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 36 }}>
          <Label theme={theme} muted>
            {name}
          </Label>
        </View>
        <View
          style={{
            flex: 1,
            height: 5,
            borderRadius: 3,
            overflow: "hidden",
            backgroundColor: c.surface2,
          }}
        >
          <View
            style={{
              height: 5,
              borderRadius: 3,
              width: ((value ?? 0) + "%") as `${number}%`,
              backgroundColor: name === "内存" && host.level !== "ok" ? color : c.accent,
            }}
          />
        </View>
        <View style={{ width: 44, alignItems: "flex-end" }}>
          <Label theme={theme} bold>
            {pct(value)}
          </Label>
        </View>
        <View style={{ width: 92, alignItems: "flex-end" }}>
          <Label theme={theme} muted lines={1}>
            {hint}
          </Label>
        </View>
      </View>
    );
  }
  return (
    <View style={{ backgroundColor: c.surface1, borderRadius: 13, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          onPress={press}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
          <Label theme={theme} bold lines={1}>
            {host.name}
          </Label>
        </Pressable>
        <WarningSwitch theme={theme} host={host} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={host.name + " 资源详情"}
        onPress={press}
        style={({ pressed }) => ({ gap: 7, opacity: pressed ? 0.7 : 1 })}
      >
        {s && (
          <>
            {bar("CPU", s.cpu, s.cores + " 核")}
            {bar("内存", memoryPercent(s), pressure(s))}
            {bar("磁盘", diskPercent(s), size(s.free) + " 可用")}
          </>
        )}
        {(host.error || host.issues.length > 0) && (
          <Label theme={theme} muted color={color} lines={2}>
            {host.error || host.issues.join(" · ")}
          </Label>
        )}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Label theme={theme} muted color={color}>
            {status(host)}
            {s ? " · " + clock(s.at) : ""}
          </Label>
          <Label theme={theme} muted>
            查看详情 ›
          </Label>
        </View>
      </Pressable>
    </View>
  );
}

export function WarningSwitch({ theme, host }: { theme: Theme; host: Host }) {
  const state = useSettings(settings);
  if (state.status !== "ready")
    return (
      <Label theme={theme} muted>
        {state.status === "loading" ? "读取预警设置…" : state.error}
      </Label>
    );
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Label theme={theme} muted>
          预警
        </Label>
        <Switch
          accessibilityLabel={host.name + "预警"}
          disabled={state.saving}
          value={host.enabled}
          onValueChange={(enabled) =>
            void state.save(
              {
                ...state.values,
                mutedHosts: toggleAlerts(state.values.mutedHosts, host.id, enabled),
              },
              state.revision,
            )
          }
        />
      </View>
      {!!state.saveError && (
        <Label theme={theme} color={theme.colors.statusDanger}>
          {state.saveError}
        </Label>
      )}
    </View>
  );
}
