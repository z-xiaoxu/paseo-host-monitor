# Host Monitor

See CPU, memory, disk space, swap and network activity for your Mac and selected Linux machines in the Paseo sidebar. Select a host, then select a bar or a peak in its chart to see the processes and Paseo agents running at that time. The dashboard follows the Paseo language setting. It uses Simplified Chinese for zh-CN and English for other languages.

## How it works

A Python probe runs on the Mac. For each configured Linux host, the plugin starts a separate SSH session and sends the probe through standard input. The probe uses the Python standard library and system utilities. No software is installed on the remote machine. Sampling defaults to every five seconds. The Mac must be awake with its Paseo daemon running.

## Setup

Use Paseo 0.22.4 or later on macOS with Node.js support for the built-in SQLite module, Python 3 at `/usr/bin/python3` and the standard macOS command-line utilities. The Mac is monitored from activation. To add a Linux host, first verify its SSH host key and configure non-interactive login with an SSH alias. The remote machine needs Python 3 on its command path and a readable `/proc` filesystem.

In the plugin settings, enter one or more SSH aliases separated by commas and save. Only configure machines you are authorized to monitor. A closed connection is retried after 30 seconds.

## Alerts and history

Each host has its own alert switch and thresholds for memory pressure or available memory, rapid memory loss, sustained CPU use, low disk space and missed samples. Disabling alerts stops new alert events and notifications for that host while sampling continues. A missing sample indicates a monitoring gap. It does not establish a system outage.

The Mac stores samples and alert events in a local SQLite database. While running, the plugin removes records older than 24 hours every minute. Disabling the plugin stops collection and cleanup and leaves the database on disk.

## Data access

The probes read system counters, process names, IDs, parent IDs and resource usage. Within the Paseo daemon's process tree they inspect process environments for `PASEO_AGENT_ID`. On macOS the process query can also expose arguments to the local probe. The probe sends metrics, process summaries and agent IDs to the Mac. It does not forward environment dumps or full argument lists. Process display names can contain user-defined text.

Connected Paseo clients can read the results. The client matches agent IDs with available session titles. Paseo notifications can include a host alias, process name and usage figures. The plugin does not send data to an external analytics service or to a model provider.

Agent attribution follows parent processes. Detached or unmarked processes may be unattributed. Summed resident memory can count shared pages multiple times. Process CPU is measured per core. Disk space refers to the volume containing the home directory.
