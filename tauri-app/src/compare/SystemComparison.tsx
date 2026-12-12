import { useEffect, useRef, useState } from "react";
import "./systemComparison.css";

type Tick = { cpu_percent: number; ram_percent: number; timer_current_ms: number };
type Props = { tick: Tick | null; connected: boolean };
type Reading = { cpu: number; ram: number; timer: number | null };
type Measurement = Reading & { at: number; count: number };
type Pair = { before?: Measurement; after?: Measurement };
type Capture = { start: number; last: number; readings: Reading[] };

const WINDOW_MS = 10_000;
const MAX_GAP_MS = 4_000;
const MIN_SAMPLES = 4;
const date = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", day: "numeric", month: "short",
});

// Retain only completed aggregates during dashboard navigation, never raw ticks.
let session: Pair = {};

function sample(tick: Tick | null): Reading | null {
  const valid = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;
  if (!tick || !valid(tick.cpu_percent) || !valid(tick.ram_percent)) return null;
  const ms = tick.timer_current_ms;
  return { cpu: tick.cpu_percent, ram: tick.ram_percent, timer: Number.isFinite(ms) && ms > 0 ? ms : null };
}

function average(rows: Reading[], at: number): Measurement {
  const mean = (key: keyof Reading) => rows.reduce((s, row) => s + (row[key] ?? 0), 0) / rows.length;
  return {
    cpu: mean("cpu"), ram: mean("ram"),
    timer: rows.every(row => row.timer !== null) ? mean("timer") : null,
    count: rows.length, at,
  };
}

function Metric({ name, before, after, timer = false }: {
  name: string; before?: number | null; after?: number | null; timer?: boolean;
}) {
  const digits = timer ? 3 : 1;
  const format = (v?: number | null) => v == null ? "—" : v.toFixed(digits) + (timer ? " ms" : "%");
  const change = before == null || after == null ? null
    : Number((Number(after.toFixed(digits)) - Number(before.toFixed(digits))).toFixed(digits));
  return (
    <tr><th scope="row">{name}</th><td>{format(before)}</td><td>{format(after)}</td>
      <td>{change === null ? "—" : (change > 0 ? "+" : "") + change.toFixed(digits) + (timer ? " ms" : " pp")}</td>
    </tr>
  );
}

function Stamp({ label, value }: { label: string; value?: Measurement }) {
  if (!value) return null;
  return <span>{label} <time dateTime={new Date(value.at).toISOString()}>{date.format(value.at)}</time> · {value.count} samples</span>;
}

export function SystemComparison({ tick, connected }: Props) {
  const [{ before, after }, setPair] = useState<Pair>(() => session);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [fresh, setFresh] = useState(false);
  const capture = useRef<Capture | null>(null);
  const latest = useRef(0);
  const running = remaining !== null;
  const available = connected && fresh && !!sample(tick);

  function stop(message: string) {
    capture.current = null;
    setRemaining(null);
    setNotice(message);
  }

  useEffect(() => {
    const row = connected ? sample(tick) : null;
    if (!row) {
      setFresh(false);
      if (capture.current) stop("Capture interrupted. No reading was saved.");
      return;
    }
    const now = Date.now();
    latest.current = now;
    setFresh(true);
    const expiry = window.setTimeout(() => setFresh(false), MAX_GAP_MS);
    const run = capture.current;
    if (run) {
      if (now < run.last || now - run.last > MAX_GAP_MS) {
        stop("Telemetry paused. Retry the capture.");
      } else if (now - run.start <= WINDOW_MS) {
        run.readings.push(row);
        run.last = now;
      }
    }
    return () => window.clearTimeout(expiry);
  }, [tick, connected]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const run = capture.current;
      if (!run) return;
      const now = Date.now();
      const elapsed = now - run.start;
      if (now < run.last || now - run.last > MAX_GAP_MS || elapsed > WINDOW_MS + 1000) {
        stop("Telemetry paused. Retry the capture.");
      } else if (elapsed < WINDOW_MS) {
        setRemaining(Math.ceil((WINDOW_MS - elapsed) / 1000));
      } else if (run.readings.length < MIN_SAMPLES || run.last - run.start < 6500) {
        stop("Not enough fresh samples. Retry the capture.");
      } else {
        const result = average(run.readings, now);
        session = before ? { before, after: result } : { before: result };
        setPair(session);
        stop(before ? "Comparison ready." : "Before saved. Repeat the same workload for After.");
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [running, before]);

  function start() {
    const now = Date.now();
    if (!available || capture.current || now - latest.current >= MAX_GAP_MS) return;
    capture.current = { start: now, last: now, readings: [] };
    setNotice("");
    setRemaining(WINDOW_MS / 1000);
  }

  const status = !connected ? "Engine disconnected." : !available ? "Waiting for fresh telemetry."
    : running ? "Collecting " + (before ? "after" : "before") + " samples. Stay on this page."
    : notice || "Keep the same apps and workload for both captures.";

  return (
    <section className="op-compare" aria-label="Before and after comparison">
      <header>
        <div>
          <h2>Before &amp; after</h2>
          <p>10-second averages · Session only · No system changes</p>
        </div>
        <div className="op-compare-actions">
          {running ? <button type="button" onClick={() => stop("Capture cancelled.")}>Cancel</button> : <>
            {before && <button type="button" onClick={() => { session = {}; setPair(session); setNotice("Comparison reset."); }}>Reset</button>}
            <button type="button" disabled={!available} onClick={start} className="op-compare-main">
              {after ? "Retake after" : before ? "Capture after" : "Capture before"}
            </button>
          </>}
        </div>
      </header>
      <div className="op-compare-status">
        <span role="status">{status}</span>
        {remaining !== null && <span className="op-compare-progress">
          <progress max={10} value={10 - remaining} aria-label="Capture progress" /> {remaining}s
        </span>}
      </div>
      <table aria-label="System measurements">
        <thead><tr><th scope="col">Metric</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th></tr></thead>
        <tbody>
          <Metric name="CPU" before={before?.cpu} after={after?.cpu} />
          <Metric name="RAM" before={before?.ram} after={after?.ram} />
          <Metric name="Timer" before={before?.timer} after={after?.timer} timer />
        </tbody>
      </table>
      {before && <div className="op-compare-times"><Stamp label="Before" value={before} /><Stamp label="After" value={after} /></div>}
      <p>pp = percentage points. Timer shows system timer resolution, not frame time. These readings do not measure FPS.</p>
    </section>
  );
}
