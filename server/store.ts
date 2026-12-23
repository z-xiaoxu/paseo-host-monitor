import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type LogEntry, type Sample, memoryPercent } from "../shared/monitor";

const day = 86400000;
export function openStore() {
  const dir = join(
    process.env.PASEO_HOME ?? join(homedir(), ".paseo"),
    "plugin-data",
    "paseo-host-monitor",
  );
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, "history.sqlite"));
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS samples (
      host TEXT, at INTEGER, cpu REAL, memory REAL, body TEXT, PRIMARY KEY (host,at)
    );
    CREATE INDEX IF NOT EXISTS trend ON samples(host,at,cpu,memory);
    CREATE TABLE IF NOT EXISTS events (host TEXT, at INTEGER, level TEXT, text TEXT);
  `);
  const insert = db.prepare("INSERT INTO samples VALUES (?,?,?,?,?)");
  const log = db.prepare("INSERT INTO events VALUES (?,?,?,?)");
  const get = db.prepare("SELECT body FROM samples WHERE host=? AND at=?");
  const purge = () => {
    const cutoff = Date.now() - day;
    db.prepare("DELETE FROM samples WHERE at < ?").run(cutoff);
    db.prepare("DELETE FROM events WHERE at < ?").run(cutoff);
  };
  purge();
  return {
    purge,
    save(host: string, s: Sample) {
      insert.run(host, s.at, s.cpu, memoryPercent(s), JSON.stringify(s));
    },
    event(host: string, e: LogEntry) {
      log.run(host, e.at, e.level, e.text);
    },
    read(host: string, at: number): Sample | null {
      const row = get.get(host, at);
      return row ? JSON.parse(row.body as string) : null;
    },
    history(host: string, minutes: number) {
      const to = Date.now(),
        from = to - minutes * 60000;
      // Keep the actual observation at each peak, so selecting a spike
      // returns the process table from the same instant.
      const width = (to - from) / 100;
      const points = db
        .prepare(
          `
        WITH source AS (
          SELECT at,cpu,memory,CAST((at-?)/? AS INTEGER) AS bucket FROM samples
          WHERE host=? AND at BETWEEN ? AND ?
        )
        SELECT at,cpu,memory FROM source WHERE at IN (
          SELECT at FROM source GROUP BY bucket HAVING max(memory) IS NOT NULL
          UNION SELECT at FROM source GROUP BY bucket HAVING max(cpu) IS NOT NULL
        ) ORDER BY at
      `,
        )
        .all(from, width, host, from, to) as { at: number; cpu: number | null; memory: number }[];
      const events = db
        .prepare(
          "SELECT at,level,text FROM events WHERE host=? AND at BETWEEN ? AND ? ORDER BY at DESC",
        )
        .all(host, from, to) as LogEntry[];
      return { from, to, points, events };
    },
    close() {
      db.close();
    },
  };
}
