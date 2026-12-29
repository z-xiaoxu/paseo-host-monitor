import type {
  PluginClientContext,
  PluginSidebarItemProps,
  PluginPopoverProps,
} from "@getpaseo/plugin/client";
import { SidebarRow, ScrollView } from "@getpaseo/plugin/client/ui";
import { View } from "react-native";
import { HostCard, Label, useMonitor, tone } from "./client/common";
import { Dashboard } from "./client/Dashboard";
import { Settings } from "./client/Settings";
import { messages, useMonitorText } from "./client/i18n";
import { createMonitor, type Monitor } from "./client/monitor";

function Summary({ theme, openScreen, monitor }: PluginPopoverProps & { monitor: Monitor }) {
  const { t } = useMonitorText();
  const { hosts, error, connection } = useMonitor(monitor);
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View
        style={{
          padding: 16,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Label theme={theme} bold>
          {t("title")}
        </Label>
        <Label theme={theme} muted>
          {connection ?? t("perHost")}
        </Label>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 12, gap: 10 }}>
        {error && (
          <Label theme={theme} color={theme.colors.statusDanger}>
            {error}
          </Label>
        )}
        {hosts.map((h) => (
          <HostCard
            key={h.id}
            theme={theme}
            host={h}
            press={() => openScreen({ screenId: "resources", params: { id: h.id } })}
          />
        ))}
      </ScrollView>
    </View>
  );
}
function MonitorItem({
  theme,
  currentScreen,
  openPopover,
  monitor,
}: PluginSidebarItemProps & { monitor: Monitor }) {
  const { t } = useMonitorText();
  const { hosts, error, connection } = useMonitor(monitor);
  const watching = hosts.filter((h) => h.enabled);
  const allMuted = hosts.length > 0 && !watching.length;
  const count = watching.filter((h) => h.level !== "ok" || h.error).length;
  const severity =
    error || watching.some((h) => h.error || h.level === "critical")
      ? "critical"
      : count
        ? "warn"
        : "ok";
  const text =
    connection ??
    (error
      ? t("settingsError")
      : allMuted
        ? t("muted")
        : count
          ? t("alerts", { count })
          : t("onlineCount", { total: hosts.filter((h) => h.last && !h.error).length }));
  return (
    <SidebarRow
      icon="Activity"
      active={currentScreen?.screenId === "resources"}
      trailing={
        <Label
          theme={theme}
          muted
          bold
          color={connection || allMuted ? theme.colors.foregroundMuted : tone(theme, severity)}
        >
          {text}
        </Label>
      }
      onPress={() => openPopover((props) => <Summary {...props} monitor={monitor} />)}
    />
  );
}
export default function contribute(client: PluginClientContext) {
  const monitor = createMonitor(client);
  client.addSidebarFooterItem({
    id: "resources",
    title: messages.message("title"),
    Component: (props) => <MonitorItem {...props} monitor={monitor} />,
  });
  client.addScreen({
    id: "resources",
    title: messages.message("title"),
    Component: (props) => <Dashboard {...props} monitor={monitor} />,
  });
  client.addSettingsScreen({
    id: "monitor",
    title: messages.message("title"),
    icon: "Activity",
    Component: Settings,
  });
  return monitor.dispose;
}
