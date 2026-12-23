import { useState } from "react";
import { useSettings } from "@getpaseo/plugin/client";
import { View, TextInput } from "react-native";
import { defaults, settings, thresholds, type Thresholds, type Host } from "../shared/monitor";
import { Chip, Label, type Theme } from "./common";

const fields = {
  warn: ["可用内存低于", "%"],
  memorySeconds: ["内存预警持续时间", "秒"],
  critical: ["可用内存低于此值立即告警", "%"],
  drop: ["2 分钟内可用内存降幅占总量", "%"],
  cpu: ["CPU 使用率达到", "%"],
  cpuSeconds: ["CPU 持续时间", "秒"],
  disk: ["主目录磁盘剩余低于", "%"],
  offlineSeconds: ["未收到采样", "秒"],
} as const;
type Field = keyof typeof fields;
const keys = Object.keys(fields) as Field[];
export type Draft = Partial<Record<keyof Thresholds, string>>;

export function parseLimits(saved: Thresholds, draft: Draft) {
  const input = { ...saved, pressure: draft.pressure ?? saved.pressure };
  for (const k of keys) if (draft[k] !== undefined) input[k] = Number(draft[k]);
  const result = thresholds.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const key = issue.path[0] as Field | undefined;
  if (!key) return issue.message;
  const range =
    fields[key][1] === "%"
      ? key === "cpu" || key === "drop"
        ? "1–100"
        : "1–99"
      : key === "offlineSeconds"
        ? "20–3600"
        : "1–3600";
  return fields[key][0] + "应为 " + range + " 的整数";
}

export function LimitFields({
  theme,
  id,
  saved,
  draft,
  change,
}: {
  theme: Theme;
  id: string;
  saved: Thresholds;
  draft: Draft;
  change: (d: Draft) => void;
}) {
  const c = theme.colors;
  const isMac = id === "local";
  return (
    <View style={{ gap: 10 }}>
      {isMac && (
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <Label theme={theme}>内存压力</Label>
          {(["warning", "critical"] as const).map((value) => (
            <Chip
              key={value}
              theme={theme}
              active={(draft.pressure ?? saved.pressure) === value}
              press={() => change({ ...draft, pressure: value })}
            >
              {value === "warning" ? "偏高及以上" : "仅严重"}
            </Chip>
          ))}
        </View>
      )}
      {keys.map((k) => {
        if (isMac && (k === "warn" || k === "critical" || k === "memorySeconds")) return null;
        const [title, unit] = fields[k];
        return (
          <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Label theme={theme}>{title}</Label>
            </View>
            <TextInput
              accessibilityLabel={title + "（" + unit + "）"}
              keyboardType="number-pad"
              value={draft[k] ?? String(saved[k])}
              onChangeText={(v) => change({ ...draft, [k]: v })}
              style={{
                width: 74,
                textAlign: "center",
                color: c.foreground,
                backgroundColor: c.surface0,
                borderColor: c.border,
                borderWidth: 1,
                borderRadius: 8,
                padding: 8,
                fontSize: theme.fontSize?.base ?? 14,
              }}
            />
            <Label theme={theme} muted>
              {unit}
            </Label>
          </View>
        );
      })}
    </View>
  );
}

export function ThresholdPanel({ host, theme }: { host: Host; theme: Theme }) {
  const state = useSettings(settings);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState(false);
  if (state.status !== "ready")
    return (
      <Label theme={theme} muted>
        {state.status === "loading" ? "读取阈值…" : state.error}
      </Label>
    );
  const current = state.values.limits[host.id] ?? defaults;
  const next = parseLimits(current, draft ?? {});
  async function submit() {
    if (state.status !== "ready" || state.saving || typeof next === "string") return;
    const limits = { ...state.values.limits, [host.id]: next };
    if (await state.save({ ...state.values, limits }, state.revision)) {
      setDraft(null);
      setSaved(true);
    }
  }
  return (
    <View style={{ gap: 12, maxWidth: 640 }}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <Chip
          theme={theme}
          press={() => {
            setDraft(draft ? null : {});
            setSaved(false);
          }}
        >
          {draft ? "取消修改" : "预警阈值"}
        </Chip>
        {saved && (
          <Label theme={theme} muted color={theme.colors.statusSuccess}>
            已保存
          </Label>
        )}
        {draft && (
          <Label theme={theme} muted lines={1}>
            仅修改 {host.name}
          </Label>
        )}
      </View>
      {draft && (
        <>
          <LimitFields theme={theme} id={host.id} saved={current} draft={draft} change={setDraft} />
          {typeof next === "string" && (
            <Label theme={theme} color={theme.colors.statusDanger}>
              {next}
            </Label>
          )}
          {state.saveError && (
            <Label theme={theme} color={theme.colors.statusDanger}>
              {state.saveError}
            </Label>
          )}
          <View style={{ alignSelf: "flex-start" }}>
            <Chip theme={theme} active press={submit}>
              {state.saving ? "正在保存…" : "保存阈值"}
            </Chip>
          </View>
        </>
      )}
    </View>
  );
}
