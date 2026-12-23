# Paseo Host Monitor · 主机资源

Monitor your Mac and Linux hosts from Paseo. Select a CPU or memory spike to inspect the processes and agents that were active at that instant. Each machine has independent alerts and thresholds.

[English guide](OVERVIEW.md) · [中文说明](OVERVIEW.zh-CN.md)

![The host dashboard showing 15 minutes of sample CPU and memory history, live metrics and two example agents](assets/dashboard-en.png)

The dashboard follows the Paseo language setting and supports English and [Simplified Chinese](assets/dashboard.png). Both screenshots use sample data.

## Install from GitHub

Run this command on the Mac running your Paseo daemon. The plugin requires Paseo 0.22.4 or later, the built-in Node.js SQLite module and Python 3. Review the [data access and SSH behavior](OVERVIEW.md#data-access) before enabling it. Paseo plugins run without a sandbox.

```sh
paseo plugin install git:z-xiaoxu/paseo-host-monitor
```

Open **Host Monitor** at the bottom of the sidebar. The Mac is monitored immediately. To monitor Linux hosts, open the plugin settings, enter SSH aliases with verified host keys and non-interactive login, then save. Remote hosts need Python 3 and a readable procfs. No plugin is installed there.

## Use

- **Alerts** toggles alerts independently for each host. Sampling continues when alerts are off.
- **Alert thresholds** adjusts the selected machine's thresholds. Save changes with **Save thresholds**.
- **Back to live** returns from a selected historical snapshot to the current sample.

The Mac retains a rolling 24-hour history under `$PASEO_HOME/plugin-data/paseo-host-monitor/history.sqlite`. The default Paseo home is `~/.paseo`. Data collection pauses when the Mac sleeps or its daemon stops.

## Development

The plugin uses Paseo-provided libraries and has no dependency installation step at runtime. For a local checkout, install the development dependencies and check types with the following commands.

```sh
npm ci --ignore-scripts
npm run typecheck
```
