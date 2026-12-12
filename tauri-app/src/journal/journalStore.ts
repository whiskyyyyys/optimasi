// Only closed-set labels and completion time may cross the storage/export boundary.
const KEY = "optimasi.activity.v1";
const LIMIT = 20;
const labels = {
  run_preset: "Run preset",
  set_memory_mode: "Memory mode",
  clean_ram_memreduct: "RAM cleanup",
} as const;
type Action = keyof typeof labels;
type Mode = "Preview" | "Live" | "Unknown";
type Outcome = "Complete" | "Partial" | "Failed";
type Entry = Readonly<{ at: number; action: Action; mode: Mode; outcome: Outcome }>;
type Snapshot = { entries: readonly Entry[]; temporary: boolean };

function allowed(value: unknown): value is Action {
  return typeof value === "string" && Object.hasOwn(labels, value);
}

function read(): Snapshot {
  try {
    const raw = window.localStorage.getItem(KEY);
    const rows: unknown = raw && raw.length <= 8192 ? JSON.parse(raw) : [];
    const entries: Entry[] = [];
    if (Array.isArray(rows)) {
      for (const row of rows.slice(0, LIMIT)) {
        if (!row || typeof row !== "object") continue;
        const { at, action, mode, outcome } = row;
        if (!Number.isSafeInteger(at) || at < 0 || at > 8640000000000000 || !allowed(action)) continue;
        if (mode !== "Preview" && mode !== "Live" && mode !== "Unknown") continue;
        if (outcome !== "Complete" && outcome !== "Partial" && outcome !== "Failed") continue;
        entries.push({ at, action, mode, outcome });
      }
    }
    return { entries, temporary: false };
  } catch {
    return { entries: [], temporary: true };
  }
}

let state = read();
const listeners = new Set<() => void>();
function notify() {
  for (const fn of listeners) fn();
}
function save(entries: Entry[]) {
  try {
    if (entries.length) window.localStorage.setItem(KEY, JSON.stringify(entries));
    else window.localStorage.removeItem(KEY);
    state = { entries, temporary: false };
  } catch {
    state = { entries, temporary: true };
  }
  notify();
}

function onStorage(event: StorageEvent) {
  if (event.key === KEY || event.key === null) {
    state = read();
    notify();
  }
}

export function subscribeJournal(listener: () => void) {
  if (!listeners.size && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
    if (!state.temporary) state = read();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}
export const journalSnapshot = () => state;
export const clearJournal = () => save([]);
export const actionLabel = (action: Action) => labels[action];

export function recordEngineAction(
  method: string, result: unknown, rejected = false, dryRunHint?: boolean
): void {
  if (!allowed(method)) return;
  try {
    const r = result as { succeeded?: unknown; failed?: unknown; success?: unknown; ok?: unknown } | null;
    const mode: Mode = dryRunHint === true ? "Preview" : dryRunHint === false ? "Live" : "Unknown";
    let outcome: Outcome = "Complete";
    if (rejected || result === false || r?.success === false || r?.ok === false) outcome = "Failed";
    else if (typeof r?.failed === "number" && r.failed > 0) {
      outcome = typeof r.succeeded === "number" && r.succeeded === 0 ? "Failed" : "Partial";
    }
    const previous = state.temporary ? state : read();
    save([{ at: Date.now(), action: method, mode, outcome }, ...previous.entries.slice(0, LIMIT - 1)]);
  } catch {
    // A journal failure must not change the outcome of the actual RPC.
  }
}

export function journalSummary(entries: readonly Entry[]) {
  return ["Optimasi | Activity journal (UTC)", ...entries.map(({ at, action, mode, outcome }) =>
    [new Date(at).toISOString(), labels[action], mode, outcome].join(" | ")
  )].join("\n");
}
