import { useState } from "react";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { View, TextInput, Switch } from "react-native";
import { aliasPattern, defaults, hostId, settings, toggleAlerts, type Config } from "../shared/monitor";
import { Chip, Label, type Theme } from "./common";
import { useMonitorText } from "./i18n";
import { type Draft, LimitFields, parseLimits } from "./Thresholds";

function Form({
  theme,
  saved,
  saving,
  save,
}: {
  theme: Theme;
  saved: Config;
  saving: boolean;
  save: (v: Config) => Promise<boolean>;
}) {
  const { t } = useMonitorText();
  const [aliases, setAliases] = useState(saved.hosts.join(", "));
  const [seconds, setSeconds] = useState(saved.seconds);
  const [muted, setMuted] = useState(saved.mutedHosts);
  const hosts = [...new Set(aliases.split(/[,，\s]+/).filter(Boolean))];
  const targets = [null, ...hosts].map((alias) => ({ id: hostId(alias), name: alias ?? t("local") }));
  const [open, setOpen] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState("");
  const c = theme.colors;
  const input = {
    backgroundColor: c.surface1,
    color: c.foreground,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 8,
    padding: 10,
    fontSize: theme.fontSize?.base ?? 14,
  };
  function submit() {
    if (hosts.some((h) => !aliasPattern.test(h))) return setError(t("invalidAliases"));
    const limits: Config["limits"] = {};
    for (const { id, name } of targets) {
      const parsed = parseLimits(saved.limits[id] ?? defaults, drafts[id] ?? {}, t);
      if (typeof parsed === "string") {
        setOpen(id);
        return setError(name + " · " + parsed);
      }
      limits[id] = parsed;
    }
    const mutedHosts = targets.map((h) => h.id).filter((id) => muted.includes(id));
    setError("");
    if (!saving) void save({ hosts, seconds, limits, mutedHosts });
  }
  return (
    <View style={{ gap: 14, maxWidth: 660, width: "100%" }}>
      <Label theme={theme} bold big>
        {t("hosts")}
      </Label>
      <Label theme={theme} muted>
        {t("setup")}
      </Label>
      <TextInput
        accessibilityLabel={t("aliases")}
        value={aliases}
        onChangeText={setAliases}
        placeholder={t("example")}
        placeholderTextColor={c.foregroundMuted}
        style={input}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Label theme={theme}>{t("frequency")}</Label>
        {([5, 10, 15] as const).map((v) => (
          <Chip theme={theme} key={v} active={seconds === v} press={() => setSeconds(v)}>
            {v} {t("seconds")}
          </Chip>
        ))}
      </View>
      <View style={{ height: 1, backgroundColor: c.border }} />
      <Label theme={theme} bold big>
        {t("alertSettings")}
      </Label>
      <Label theme={theme} muted>
        {t("alertHelp")}
      </Label>
      {targets.map(({ id, name }) => (
        <View key={id} style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Label theme={theme} lines={1}>
                {name}
              </Label>
            </View>
            <Chip theme={theme} active={open === id} press={() => setOpen(open === id ? null : id)}>
              {open === id ? t("less") : t("limits")}
            </Chip>
            <Switch
              accessibilityLabel={t("alertSwitch", { host: name })}
              value={!muted.includes(id)}
              onValueChange={(enabled) => setMuted((current) => toggleAlerts(current, id, enabled))}
            />
          </View>
          {open === id && (
            <LimitFields
              theme={theme}
              id={id}
              saved={saved.limits[id] ?? defaults}
              draft={drafts[id] ?? {}}
              change={(draft) => setDrafts((prev) => ({ ...prev, [id]: draft }))}
            />
          )}
        </View>
      ))}
      {!!error && (
        <Label theme={theme} color={c.statusDanger}>
          {error}
        </Label>
      )}
      <View style={{ alignSelf: "flex-start" }}>
        <Chip theme={theme} active press={submit}>
          {saving ? t("saving") : t("save")}
        </Chip>
      </View>
    </View>
  );
}

export function Settings({ theme }: PluginSurfaceProps) {
  const { t } = useMonitorText();
  const state = useSettings(settings);
  return (
    <ScrollView contentContainerStyle={{ gap: 12, padding: 20 }}>
      {state.status === "ready" ? (
        <Form
          key={state.revision}
          theme={theme}
          saved={state.values}
          saving={state.saving}
          save={(v) => state.save(v, state.revision)}
        />
      ) : (
        <Label theme={theme}>{state.status === "loading" ? t("loadingSettings") : state.error}</Label>
      )}
      {!!state.saveError && (
        <Label theme={theme} color={theme.colors.statusDanger}>
          {state.saveError}
        </Label>
      )}
    </ScrollView>
  );
}
