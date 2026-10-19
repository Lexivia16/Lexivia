/**
 * DatasetOverview.jsx — the team's live view of its dataset
 *
 *   Overview  → how much was collected, how far annotation is, conflicts,
 *               and WHO collected / annotated WHAT
 *   Samples   → every sample with its collected assets and, per task, the answer
 *               of EACH annotator (several people can answer the same task)
 *
 * Read-only. Data comes from routes/dataset_overview.py:
 *   GET /competitions/{id}/dataset/overview
 *   GET /competitions/{id}/dataset/samples?page=&page_size=&status=
 */

import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import CompetitionSidebar from "../components/CompetitionSidebar";
import { withPhaseGate } from "../components/PhaseGate";
import CompetitionTopbar from "../components/CompetitionTopbar";
import "../styles/DataCollection.css";
import "../styles/DatasetOverview.css";

const API = "http://127.0.0.1:8000";
function authHeader() {
  const t = localStorage.getItem("token");
  return t ? { Authorization: `Bearer ${t}` } : {};
}

const STATUS_LABEL = {
  NOT_STARTED: "Not started",
  PARTIAL: "Partial",
  COMPLETED: "Completed",
  CONFLICT: "Conflict",
  CONFLICT_RESOLUTION: "Conflict resolution",
};
const FILTERS = [
  ["all", "All"],
  ["completed", "Completed"],
  ["partial", "Partial"],
  ["not_started", "Not started"],
  ["conflict", "Conflicts"],
];

const fmtSeconds = (s) => {
  const n = Math.round(s || 0);
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), sec = n % 60;
  return h ? `${h}h ${m}m` : m ? `${m}m ${sec}s` : `${sec}s`;
};
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");

// ─────────────────────────────────────────────────────────────────────────────
// Small pieces
// ─────────────────────────────────────────────────────────────────────────────

function Person({ p, me, sub }) {
  return (
    <div className="ds-person">
      <div className="dc-avatar">{p.initials}</div>
      <div className="ds-person-text">
        <span className="dc-member-name">{p.name}{p.id === me ? " (you)" : ""}</span>
        {sub && <span className="ds-sub">{sub}</span>}
      </div>
    </div>
  );
}

function StatCard({ label, value, tone }) {
  return (
    <div className={`ds-stat ${tone ? `ds-stat-${tone}` : ""}`}>
      <span className="ds-stat-num">{(value ?? 0).toLocaleString()}</span>
      <span className="ds-stat-lbl">{label}</span>
    </div>
  );
}

function ProgressBar({ done, total }) {
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="ds-bar-wrap" title={`${pct}%`}>
      <div className="dc-progress-bar" style={{ margin: 0 }}>
        <div className="dc-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="ds-sub">{done} / {total} · {pct}%</span>
    </div>
  );
}

function StatusPill({ status }) {
  return <span className={`ds-status ds-status-${status}`}>{STATUS_LABEL[status] || status}</span>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Overview tab
// ─────────────────────────────────────────────────────────────────────────────

function Overview({ data }) {
  const t = data.totals;
  const done = t.completed;
  const annotatedPct = t.total ? Math.round((done / t.total) * 100) : 0;
  const maxDay = Math.max(1, ...data.samples_per_day.map((d) => d.count));

  return (
    <>
      <div className="ds-stats">
        <StatCard label="Samples collected" value={t.total} />
        <StatCard label="Completed" value={t.completed} tone="ok" />
        <StatCard label="Partial" value={t.partial} tone="warn" />
        <StatCard label="Not started" value={t.not_started} />
        <StatCard label="Conflicts to resolve" value={t.conflicts_to_resolve} tone="bad" />
        <StatCard label="Conflicts resolved" value={t.resolved_conflicts} tone="ok" />
      </div>

      {data.configured ? (
        <div className="dc-panel-card ds-card">
          <div className="ds-card-head">
            <p className="dc-panel-section-title">ANNOTATION PROGRESS</p>
            <span className="ds-sub">
              {data.required_annotators} annotator{data.required_annotators === 1 ? "" : "s"} per sample
              {data.adjudication ? " · extra annotator breaks ties" : ""}
            </span>
          </div>
          <ProgressBar done={done} total={t.total} />
          <p className="ds-sub" style={{ marginTop: 6 }}>{annotatedPct}% of samples are fully annotated.</p>
        </div>
      ) : (
        <div className="dc-panel-card ds-card">
          <p className="ds-sub">Annotation isn't configured yet (annotators per sample or tasks are missing), so only collected data is shown.</p>
        </div>
      )}

      <div className="ds-grid">
        {/* Collected data */}
        <div className="dc-panel-card ds-card">
          <p className="dc-panel-section-title">COLLECTED DATA</p>
          {data.assets.length === 0 && <p className="ds-sub">No assets defined.</p>}
          {data.assets.map((a) => (
            <div key={a.key} className="ds-row">
              <div>
                <span className="ds-row-title">{a.name}</span>
                <span className="ds-sub">{a.type}</span>
              </div>
              <div className="ds-row-right">
                <b>{a.count.toLocaleString()}</b>
                <span className="ds-sub">
                  {a.kind === "audio" && `${fmtSeconds(a.total_seconds)} total${a.avg_seconds ? ` · avg ${a.avg_seconds}s` : ""}`}
                  {a.kind === "text" && `${(a.total_words || 0).toLocaleString()} words${a.avg_words ? ` · avg ${a.avg_words}` : ""}`}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Contributors */}
        <div className="dc-panel-card ds-card">
          <p className="dc-panel-section-title">WHO COLLECTED</p>
          {data.contributors.length === 0 && <p className="ds-sub">No samples yet.</p>}
          {data.contributors.map((c) => (
            <div key={c.id} className="ds-row">
              <Person p={c} me={data.me} />
              <div className="ds-row-right"><b>{c.samples}</b><span className="ds-sub">sample{c.samples === 1 ? "" : "s"}</span></div>
            </div>
          ))}
        </div>
      </div>

      {/* Per-day */}
      {data.samples_per_day.length > 0 && (
        <div className="dc-panel-card ds-card">
          <p className="dc-panel-section-title">SAMPLES PER DAY</p>
          <div className="ds-days">
            {data.samples_per_day.slice(-30).map((d) => (
              <div key={d.date} className="ds-day" title={`${d.date}: ${d.count}`}>
                <div className="ds-day-bar" style={{ height: `${Math.max(6, (d.count / maxDay) * 100)}%` }} />
              </div>
            ))}
          </div>
          <p className="ds-sub">Last {Math.min(30, data.samples_per_day.length)} active day(s)</p>
        </div>
      )}

      {/* Tasks */}
      {data.tasks.length > 0 && (
        <>
          <p className="ds-section">ANNOTATION BY TASK</p>
          <div className="ds-grid">
            {data.tasks.map((task) => {
              const maxCount = Math.max(1, ...task.distribution.map((d) => d.count));
              return (
                <div key={task.key} className="dc-panel-card ds-card">
                  <div className="ds-card-head">
                    <span className="ds-row-title">{task.name}</span>
                    <span className="ds-sub">{task.label}</span>
                  </div>
                  <ProgressBar done={task.samples_satisfied} total={t.total} />
                  <div className="ds-mini">
                    <span>Answers <b>{task.answers}</b></span>
                    <span>Samples touched <b>{task.samples_with_answers}</b></span>
                    <span>Annotators <b>{task.annotators}</b></span>
                    {task.total_spans != null && <span>Spans <b>{task.total_spans}</b></span>}
                    {task.avg_words != null && <span>Avg words <b>{task.avg_words}</b></span>}
                  </div>
                  {task.distribution.length > 0 && (
                    <div className="ds-dist">
                      {task.distribution.map((d) => (
                        <div key={d.label} className="ds-dist-row">
                          <span className="ds-dist-label" title={d.label}>{d.label}</span>
                          <div className="ds-dist-track"><div className="ds-dist-fill" style={{ width: `${(d.count / maxCount) * 100}%` }} /></div>
                          <span className="ds-dist-n">{d.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Annotators */}
      <p className="ds-section">WHO ANNOTATED WHAT</p>
      <div className="dc-panel-card ds-card">
        {data.annotators.length === 0 && <p className="ds-sub">Nobody has submitted an annotation yet.</p>}
        {data.annotators.map((a) => (
          <div key={a.id} className="ds-annotator">
            <Person
              p={a} me={data.me}
              sub={`${a.annotated} sample${a.annotated === 1 ? "" : "s"} · ${a.completed} completed · ${a.partial} partial`
                + (a.conflicts_handled ? ` · conflicts: ${a.conflicts_handled} handled, ${a.conflicts_resolved} resolved` : "")}
            />
            <div className="ds-chips">
              {a.by_task.filter((x) => x.answers > 0).map((x) => (
                <span key={x.key} className="ds-chip">{x.name} <b>{x.answers}</b></span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Samples tab
// ─────────────────────────────────────────────────────────────────────────────

function AnswerValue({ answer, value }) {
  const v = value || {};
  if (answer === "labels") return <span>{(v.labels || []).map((l) => <span key={l} className="ds-label">{l}</span>)}</span>;
  if (answer === "spans")
    return v.none ? <span className="ds-sub">No spans</span> : (
      <span>
        {(v.spans || []).map((s, i) => (
          <span key={i} className="ds-label">
            {s.label}: {s.text != null ? `“${s.text}”` : `${s.start_time}s–${s.end_time}s`}
          </span>
        ))}
      </span>
    );
  if (answer === "qa") return <span>Q: {v.question} — A: {v.answer}</span>;
  return <span className="ds-text-answer">{v.text}</span>;
}

function SampleCard({ item, tasks, me }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`dc-widget ds-sample ${item.status.startsWith("CONFLICT") ? "ds-sample-conflict" : ""}`}>
      <button type="button" className="ds-sample-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="ds-sample-title">Sample #{item.number}</span>
        <StatusPill status={item.status} />
        {item.ever_conflict && !item.status.startsWith("CONFLICT") && <span className="ds-status ds-status-RESOLVED">Conflict resolved</span>}
        <span className="ds-sub ds-grow">collected by {item.contributor.name} · {fmtDate(item.submitted_at)}</span>
        <span className="ds-avatars">
          {item.annotators.slice(0, 4).map((a) => <span key={a.id} className="dc-avatar ds-mini-avatar" title={a.name}>{a.initials}</span>)}
          {item.annotators.length > 4 && <span className="ds-sub">+{item.annotators.length - 4}</span>}
        </span>
        <span className="ds-caret">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="ds-sample-body">
          <p className="ds-section ds-section-first">COLLECTED DATA</p>
          {item.assets.map((a) => (
            <div key={a.key} className="ds-asset">
              <p className="dc-field-label">{a.name.toUpperCase()} · {a.type}</p>
              {a.kind === "audio"
                ? (a.audio_url ? <audio controls src={a.audio_url} style={{ width: "100%" }} /> : <p className="ds-sub">Audio unavailable.</p>)
                : <div className="ds-asset-text">{a.text}</div>}
            </div>
          ))}

          <p className="ds-section">ANNOTATIONS</p>
          {tasks.map((t) => {
            const a = item.answers[t.key];
            return (
              <div key={t.key} className="ds-task">
                <div className="ds-task-head">
                  <span className="ds-row-title">{t.name}</span>
                  <span className={`ds-task-state ds-task-${a.status}`}>
                    {a.status === "SATISFIED" ? "Done" : a.status === "CONFLICT" ? "Conflict" : `${a.count} answer${a.count === 1 ? "" : "s"} · ${a.needed_more} more needed`}
                  </span>
                </div>
                {a.entries.length === 0 && <p className="ds-sub">No one has answered this yet.</p>}
                {a.entries.map((e, i) => (
                  <div key={i} className="ds-entry">
                    <Person p={e.annotator} me={me} sub={`${fmtDate(e.created_at)}${e.complete ? "" : " · partial"}`} />
                    <div className="ds-entry-value"><AnswerValue answer={t.answer} value={e.value} /></div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Samples({ competitionId, me }) {
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`${API}/competitions/${competitionId}/dataset/samples?page=${page}&page_size=10&status=${status}`, { headers: authHeader() })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(typeof j.detail === "string" ? j.detail : "Could not load samples.");
        return j;
      })
      .then((j) => { if (!cancelled) { setData(j); setError(""); } })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [competitionId, status, page]);

  return (
    <>
      <div className="ds-filters">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" className={`dc-label-tag ${status === k ? "active" : ""}`}
            onClick={() => { setStatus(k); setPage(1); }}>
            {label}
          </button>
        ))}
        {data && <span className="ds-sub ds-grow" style={{ textAlign: "right" }}>{data.total.toLocaleString()} sample{data.total === 1 ? "" : "s"}</span>}
      </div>

      {error && <div className="dc-widget dc-placeholder">{error}</div>}
      {loading && !data && <div className="dc-widget dc-placeholder">Loading samples…</div>}
      {data && data.items.length === 0 && !loading && <div className="dc-widget dc-placeholder">No samples match this filter.</div>}
      {data && data.items.map((it) => <SampleCard key={it.id} item={it} tasks={data.tasks} me={me} />)}

      {data && data.pages > 1 && (
        <div className="ds-pager">
          <button type="button" className="dc-label-tag" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>← Previous</button>
          <span className="ds-sub">Page {data.page} of {data.pages}</span>
          <button type="button" className="dc-label-tag" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next →</button>
        </div>
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────

function DatasetOverview() {
  const params = useParams();
  const competitionId = params.id ?? params.competitionId;

  const [title, setTitle] = useState("");
  const [tab, setTab] = useState("overview");
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    fetch(`${API}/competitions/${competitionId}/dataset/overview`, { headers: authHeader() })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(typeof j.detail === "string" ? j.detail : "Could not load the dataset.");
        return j;
      })
      .then((j) => { setOverview(j); setError(""); })
      .catch((e) => setError(e.message));
  }, [competitionId]);

  useEffect(() => {
    if (!competitionId) return;
    fetch(`${API}/competitions/${competitionId}`, { headers: authHeader() })
      .then((r) => (r.ok ? r.json() : null)).then((c) => c && setTitle(c.title)).catch(() => {});
    load();
    const iv = setInterval(load, 30_000);
    return () => clearInterval(iv);
  }, [competitionId, load]);

  return (
    <div className="dc-shell">
      <CompetitionSidebar competitionId={competitionId} competitionTitle={title} />

      <div className="dc-main">
        <CompetitionTopbar competitionId={competitionId} competitionTitle={title || "Competition"} status="LAB ACTIVE" showDatasetHub={false} />

        <div className="dc-body">
          <div className="dc-header">
            <div>
              <h1 className="dc-title">{overview?.scope?.kind === "solo" ? "My Dataset" : "Team Dataset"}</h1>
              <p className="dc-subtitle">
                The current state of your dataset: what was collected, how far annotation has come, and who contributed what.
                Several people can annotate the same sample and the same task — every answer is listed with its author.
              </p>
              {overview?.scope && overview.scope.kind !== "organizer" && (
                <p className="dc-subtitle" style={{ marginTop: 4 }}>
                  {overview.scope.kind === "team"
                    ? `${overview.scope.team_name || "Your team"} · ${overview.scope.size} member${overview.scope.size === 1 ? "" : "s"} — only your team can see this data.`
                    : "Only you can see this data."}
                </p>
              )}
            </div>
            <div className="dc-header-right">
              <div className="dc-total-badge">
                <span className="dc-total-num">{(overview?.totals?.total ?? 0).toLocaleString()}</span>
                <span className="dc-total-lbl">Total Samples</span>
              </div>
            </div>
          </div>

          <div className="ds-tabs" role="tablist">
            {[["overview", "Overview"], ["samples", "Samples"]].map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k}
                className={`ds-tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>

          {error && <div className="dc-widget dc-placeholder">{error}</div>}
          {!error && !overview && <div className="dc-widget dc-placeholder">Loading dataset…</div>}
          {overview && tab === "overview" && <Overview data={overview} />}
          {overview && tab === "samples" && <Samples competitionId={competitionId} me={overview.me} />}
        </div>
      </div>
    </div>
  );
}

export default withPhaseGate(DatasetOverview, "team-dataset");