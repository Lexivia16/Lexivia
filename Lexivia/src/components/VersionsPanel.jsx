import { useEffect, useState, useCallback } from "react";
import { t as __msg } from "../i18n/index.js";

/**
 * Dataset versions for the team dataset page.
 * Drop into DatasetOverview.jsx:   <VersionsPanel competitionId={competitionId} />
 * A version = every sample whose annotation is COMPLETED at that moment, frozen as a CSV in R2.
 */
const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const authHeader = () => ({ Authorization: `Bearer ${localStorage.getItem("token")}` });

async function call(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: { ...authHeader(), ...(opts.body ? { "Content-Type": "application/json" } : {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Request failed");
  return data;
}

const card = { background: "var(--lx-surface,#fff)", border: "1px solid var(--lx-line,#e5e7ef)", borderRadius: 14, padding: 16 };
const btn = { border: "1px solid var(--lx-line,#d5d9e5)", background: "transparent", borderRadius: 8, padding: "6px 12px", cursor: "pointer", font: "inherit", color: "inherit" };

function Diff({ v }) {
  if (!v) return null;
  return <small style={{ marginLeft: 6, color: v > 0 ? "#2f855a" : "#c53030" }}>{v > 0 ? `+${v}` : v}</small>;
}

function LabelBars({ dist }) {
  const entries = Object.entries(dist || {}).slice(0, 6);
  const max = Math.max(1, ...entries.map(([, n]) => n));
  return entries.map(([label, n]) => (
    <div key={label} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, margin: "3px 0" }}>
      <span style={{ width: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
      <div style={{ flex: 1, background: "var(--lx-teal-soft,#eef3ff)", borderRadius: 4, height: 8 }}>
        <div style={{ width: `${(n / max) * 100}%`, height: 8, borderRadius: 4, background: "#398C92" }} />
      </div>
      <span style={{ width: 36, textAlign: "right" }}>{n}</span>
    </div>
  ));
}

export default function VersionsPanel({ competitionId }) {
  const [versions, setVersions] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ tag: "", label: "", notes: "" });
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    call(`/competitions/${competitionId}/versions`).then(setVersions).catch((e) => setError(e.message));
  }, [competitionId]);
  useEffect(load, [load]);

  const run = async (fn) => {
    setBusy(true); setError(null);
    try { await fn(); load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const create = () => run(async () => {
    await call(`/competitions/${competitionId}/versions`, { method: "POST", body: JSON.stringify(form) });
    setForm({ tag: "", label: "", notes: "" }); setOpen(false);
  });
  const download = (tag) => run(async () => {
    const { url } = await call(`/competitions/${competitionId}/versions/${tag}/download`);
    window.location.href = url;
  });
  const pin = (v) => run(() => call(`/competitions/${competitionId}/versions/${v.is_pinned ? "pin" : `${v.tag}/pin`}`,
    { method: v.is_pinned ? "DELETE" : "POST" }));
  const remove = (tag) => window.confirm(__msg("Delete this version?")) &&
    run(() => call(`/competitions/${competitionId}/versions/${tag}`, { method: "DELETE" }));

  return (
    <section style={{ ...card, marginTop: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>{__msg("Dataset versions")}</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--lx-muted,#667085)" }}>
            {__msg("A version freezes every sample whose required annotations are complete, as a CSV.")}
          </p>
        </div>
        <button style={{ ...btn, background: "#398C92", color: "#fff", borderColor: "#398C92" }} onClick={() => setOpen((o) => !o)}>
          {__msg("Create version")}
        </button>
      </div>

      {open && (
        <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
          <input placeholder={__msg("Tag (optional, e.g. v1.1)")} value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })} />
          <input placeholder={__msg("Label")} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          <textarea rows={2} placeholder={__msg("Notes")} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <div><button style={btn} disabled={busy} onClick={create}>{busy ? "…" : __msg("Save version")}</button></div>
        </div>
      )}

      {error && <div style={{ color: "#c53030", marginTop: 10, fontSize: 13 }}>{__msg(error)}</div>}
      {!versions.length && <p style={{ marginTop: 16, color: "var(--lx-muted,#667085)" }}>{__msg("No version yet.")}</p>}

      <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
        {versions.map((v) => (
          <article key={v.id} style={{ ...card, borderColor: v.is_pinned ? "#398C92" : undefined }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <strong>{v.tag}{v.label ? ` — ${v.label}` : ""}{v.is_pinned ? " 📌" : ""}</strong>
              <span style={{ fontSize: 12, color: "var(--lx-muted,#667085)" }}>{v.date} · {v.created_by}</span>
            </div>
            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", margin: "10px 0", fontSize: 13 }}>
              <span>{__msg("Completed")}: <b>{v.validated_samples}</b><Diff v={v.diff.validated_samples} /></span>
              <span>{__msg("Total")}: <b>{v.total_samples}</b><Diff v={v.diff.total_samples} /></span>
              <span>{__msg("In conflict")}: <b>{v.flagged_samples}</b></span>
              <span>{__msg("In progress")}: <b>{v.pending_samples}</b></span>
            </div>
            <LabelBars dist={v.label_distribution} />
            {v.changelog?.map((c, i) => <div key={i} style={{ fontSize: 12, marginTop: 4 }}>• {c}</div>)}
            {v.notes && <p style={{ fontSize: 13, margin: "8px 0 0" }}>{v.notes}</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button style={btn} disabled={busy} onClick={() => download(v.tag)}>{__msg("Download CSV")}</button>
              <button style={btn} disabled={busy} onClick={() => pin(v)}>{v.is_pinned ? __msg("Unpin") : __msg("Pin")}</button>
              {!v.is_current && <button style={btn} disabled={busy} onClick={() => remove(v.tag)}>{__msg("Delete")}</button>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}