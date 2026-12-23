import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import { payload, type Sample } from "../shared/monitor";
import { probe } from "./probe";

// One stream per host, independent of the number of connected clients.
// A closed SSH link is reopened after 30s; ServerAlive also handles dead peers.
export function startSampler(
  alias: string | null,
  seconds: number,
  sample: (s: Sample) => void,
  failed: (message: string) => void,
) {
  let proc: ChildProcess;
  let retry: NodeJS.Timeout | undefined;
  let stopped = false;
  function start() {
    const child = alias
      ? spawn("/usr/bin/ssh", [
          "-T",
          "-oBatchMode=yes",
          "-oConnectTimeout=8",
          "-oServerAliveInterval=10",
          "-oServerAliveCountMax=3",
          "-oClearAllForwardings=yes",
          "--",
          alias,
          "python3",
          "-u",
          "-",
          String(seconds),
        ])
      : spawn("/usr/bin/python3", ["-u", "-", String(seconds)]);
    proc = child;
    let error = "";
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      error = (error + chunk).slice(-512);
    });
    child.on("error", (e) => {
      error = e.message;
    });
    child.stdin.on("error", (e) => {
      error = e.message;
    });
    child.stdin.end(probe);
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      if (stopped) return;
      try {
        const result = payload.parse(JSON.parse(line));
        sample({ ...result, at: Date.now() });
      } catch (e) {
        failed("采样失败 · " + String(e).slice(0, 180));
      }
    });
    child.once("close", (code) => {
      if (stopped) return;
      failed(error.trim().split("\n").at(-1) || "采集进程退出 · " + code);
      retry = setTimeout(start, 30000);
    });
  }
  start();
  return () => {
    stopped = true;
    clearTimeout(retry);
    proc.kill();
  };
}
