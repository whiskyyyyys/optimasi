import { useState, useSyncExternalStore } from "react";
import { actionLabel, clearJournal, journalSnapshot, journalSummary, subscribeJournal } from "./journalStore";
import "./activityJournal.css";

const time = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

export function ActivityJournal() {
  const { entries, temporary } = useSyncExternalStore(subscribeJournal, journalSnapshot, journalSnapshot);
  const [confirm, setConfirm] = useState(false);
  const [show, setShow] = useState(false);
  const summary = show && entries.length ? journalSummary(entries) : "";
  return (
    <section className="op-journal" aria-label="Activity journal">
      <header>
        <div>
          <h3>Activity journal</h3>
          <p>{temporary ? "Storage unavailable. Changes may not persist." : "Local only · Last 20 actions"}</p>
        </div>
        {entries.length > 0 && (
          <div className="op-journal-tools">
            {confirm ? <>
              <button type="button" onClick={() => setConfirm(false)}>Cancel</button>
              <button type="button" className="op-journal-warn" onClick={() => {
                clearJournal(); setConfirm(false); setShow(false);
              }}>Clear history</button>
            </> : <>
              <button type="button" aria-expanded={show} onClick={() => setShow(!show)}>{show ? "Close" : "Export"}</button>
              <button type="button" onClick={() => setConfirm(true)}>Clear</button>
            </>}
          </div>
        )}
      </header>
      {confirm && entries.length > 0 && <p role="status">Remove all entries? This won’t undo any system changes.</p>}
      {summary && <div className="op-journal-export">
        <textarea aria-label="Activity summary" readOnly rows={4} value={summary} onFocus={e => e.currentTarget.select()} />
        <a download="optimasi-activity.txt" href={"data:text/plain;charset=utf-8," + encodeURIComponent(summary)}>Download .txt</a>
      </div>}
      {entries.length ? (
        <ol aria-label="Most recent first" tabIndex={0}>
          {entries.map(({ at, action, mode, outcome }, i) => (
            <li key={at + ":" + i}>
              <span>{actionLabel(action)}<small>{mode}</small></span>
              <time dateTime={new Date(at).toISOString()}>{time.format(at)}</time>
              <strong data-outcome={outcome}>{outcome}</strong>
            </li>
          ))}
        </ol>
      ) : <p className="op-journal-empty">Preset runs, memory mode changes and RAM cleanups will appear here.</p>}
    </section>
  );
}

export default ActivityJournal;
