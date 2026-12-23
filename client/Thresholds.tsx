import { useState } from "react";
import { useSettings } from "@getpaseo/plugin/client";
import { View, TextInput } from "react-native";
import { defaults, settings, thresholds, type Thresholds, type Host } from "../shared/monitor";
import { Chip, Label, type Theme } from "./common";
import { useMonitorText, type Translate } from "./i18n";

const fields = {
  warn: ["warn", "%"],
  memorySeconds: ["memorySeconds", "seconds"],
  critical: ["criticalLimit", "%"],
  drop: ["drop", "%"],
  cpu: ["cpu", "%"],
  cpuSeconds: ["cpuSeconds", "seconds"],
  disk: ["diskLimit", "%"],
  offlineSeconds: ["offlineSeconds", "seconds"],
} as const;
type Field = keyof typeof fields;
const keys = Object.keys(fields) as Field[];
export type Draft = Partial<Record<keyof Thresholds, string>>;

export function parseLimits(saved: Thresholds, draft: Draft, t: Translate) {
  const input = { ...saved, pressure: draft.pressure ?? saved.pressure };
  for (const k of keys) if (draft[k] !== undefined) input[k] = Number(draft[k]);
  const result = thresholds.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const key = issue.path[0] as Field | undefined;
  if (!key) return t("invalidOrder");
  const range =
    fields[key][1] === "%"
      ? key === "cpu" || key === "drop"
        ? "1–100"
        : "1–99"
      : key === "offlineSeconds"
        ? "20–3600"
        : "1–3600";
  return t("integer", { field: t(fields[key][0]), range });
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
  const { t } = useMonitorText();
  const c = theme.colors;
  const isMac = id === "local";
  return (
    <View style={{ gap: 10 }}>
      {isMac && (
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <Label theme={theme}>{t("pressure")}</Label>
          {(["warning", "critical"] as const).map((value) => (
            <Chip
              key={value}
              theme={theme}
              active={(draft.pressure ?? saved.pressure) === value}
              press={() => change({ ...draft, pressure: value })}
            >
              {value === "warning" ? t("warningUp") : t("onlyCritical")}
            </Chip>
          ))}
        </View>
      )}
      {keys.map((k) => {
        if (isMac && (k === "warn" || k === "critical" || k === "memorySeconds")) return null;
        const [label, suffix] = fields[k];
        const title = t(label);
        const unit = suffix === "%" ? "%" : t(suffix);
        return (
          <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Label theme={theme}>{title}</Label>
            </View>
            <TextInput
              accessibilityLabel={title + " (" + unit + ")"}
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
  const { t } = useMonitorText();
  const state = useSettings(settings);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState(false);
  if (state.status !== "ready")
    return (
      <Label theme={theme} muted>
        {state.status === "loading" ? t("loadingLimits") : state.error}
      </Label>
    );
  const current = state.values.limits[host.id] ?? defaults;
  const next = parseLimits(current, draft ?? {}, t);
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
          {draft ? t("cancel") : t("limits")}
        </Chip>
        {saved && (
          <Label theme={theme} muted color={theme.colors.statusSuccess}>
            {t("saved")}
          </Label>
        )}
        {draft && (
          <Label theme={theme} muted lines={1}>
            {t("onlyHost", { host: host.name })}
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
              {state.saving ? t("saving") : t("saveLimits")}
            </Chip>
          </View>
        </>
      )}
    </View>
  );
}
