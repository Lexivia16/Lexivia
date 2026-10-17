import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Trophy, FileEdit, Database, CheckCircle2, ArrowUpRight, Plus, RefreshCw, Clock, ArrowRight } from "lucide-react";
import Sidebar from "../components/Sidebar";
import Topbar from "../components/Topbar";
import { supabase } from "../config/supabase";
import "../styles/Dashboard.css";
const API = (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const number = value => new Intl.NumberFormat().format(value);
const dateLabel = value => {
  if (!value) return null;
  const d = new Date(String(value).slice(0, 10) + "T12:00:00");
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
};
const metrics = [["active", "Active competitions", "Your ongoing competitions", Trophy], ["drafts", "Competition drafts", "Ready to continue editing", FileEdit], ["samples", "Samples created", "Your collected samples", Database], ["annotations", "Completed assignments", "Fully completed annotation work", CheckCircle2]];
export default function Dashboard() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState("Current");
  const request = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    const id = ++request.current;
    async function load() {
      setBusy(true);
      setError("");
      try {
        const {
          data: auth,
          error: authError
        } = await supabase.auth.getSession();
        if (controller.signal.aborted) return;
        if (authError || !auth?.session) {
          navigate("/login", {
            replace: true
          });
          return;
        }
        const session = auth.session;
        localStorage.setItem("token", session.access_token);
        localStorage.setItem("user", JSON.stringify(session.user));
        setName(session.user.user_metadata?.full_name || session.user.email?.split("@")[0] || "there");
        const headers = {
          Authorization: `Bearer ${session.access_token}`
        };
        const res = await fetch(`${API}/dashboard/overview`, {
          headers,
          signal: controller.signal
        });
        if (res.status === 401) {
          navigate("/login", {
            replace: true
          });
          return;
        }
        if (!res.ok) throw new Error("Unable to load your dashboard. Please try again.");
        const result = await res.json();
        if (!result?.stats || !Array.isArray(result.competitions) || !Array.isArray(result.actions) || !Array.isArray(result.deadlines)) throw new Error("The dashboard response is incomplete. Please try again.");
        if (!controller.signal.aborted && id === request.current) setData(result);
        // Profile lookup cannot delay or hide the dashboard.
        fetch(`${API}/profile/me`, {
          headers,
          signal: controller.signal
        }).then(r => r.ok ? r.json() : null).then(p => {
          if (!controller.signal.aborted && id === request.current && p) setName(p.full_name || p.name || p.username || session.user.user_metadata?.full_name || "there");
        }).catch(() => {});
      } catch (e) {
        if (!controller.signal.aborted && id === request.current) setError(e.message || "Unable to load your dashboard.");
      } finally {
        if (!controller.signal.aborted && id === request.current) setBusy(false);
      }
    }
    load();
    return () => controller.abort();
  }, [navigate, refresh]);
  const rows = (data?.competitions || []).filter(r => filter === "All" || filter === "Current" && ["OPEN", "UPCOMING"].includes(r.status) || filter === "Drafts" && r.status === "DRAFT" || filter === "Ended" && r.status === "CLOSED");
  return <div className="dashboard-shell">
    <Sidebar />
    <div className="dashboard-main">
      <Topbar />
      <main className="db-body" aria-busy={busy}>
        <header className="db-heading">
          <div><p className="db-eyebrow">YOUR WORKSPACE</p><h1>{name ? `Welcome back, ${name}` : "Your dashboard"}</h1><p>Pick up your work and see what needs your attention.</p></div>
          <div className="db-controls"><button className="db-button" disabled={busy} onClick={() => setRefresh(v => v + 1)} aria-label="Refresh dashboard"><RefreshCw size={16} className={busy ? "db-spin" : ""} /></button><Link className="db-button db-primary" to="/create-competition"><Plus size={16} />Create competition</Link></div>
        </header>
        {error && <div className="db-error" role="alert">{error} {data && "Showing the last loaded information."}<button className="db-button" disabled={busy} onClick={() => setRefresh(v => v + 1)}>Retry</button></div>}
        {busy && !data && <div className="db-loading" role="status">Loading your workspace…</div>}
        {data && <>
          <section className="db-metrics" aria-label="Workspace overview">{metrics.map(([key, label, note, Icon]) => <div className="db-metric" key={key}><span className={`db-metric-icon db-tone-${key}`}><Icon size={20} /></span><strong>{number(data.stats[key])}</strong><h2>{label}</h2><p>{note}</p></div>)}</section>
          <div className="db-grid">
            <section className="db-panel db-work"><div className="db-panel-head"><div><h2>Your competitions</h2><p>Organize, contribute, or continue a draft.</p></div><Link to="/competitions" className="db-text-link">Browse <ArrowUpRight size={16} /></Link></div>
              <div className="db-tabs" aria-label="Filter competitions">{["Current", "Drafts", "Ended", "All"].map(f => <button key={f} aria-pressed={filter === f} className={filter === f ? "is-selected" : ""} onClick={() => setFilter(f)}>{f}</button>)}</div>
              {rows.length ? <div className="db-competition-list">{rows.map(r => <Link className="db-competition" to={r.href} key={r.id}><span className="db-competition-icon"><Trophy size={21} /></span><div className="db-competition-copy"><div className="db-row-title"><h3>{r.title}</h3><span className={`db-status db-status-${r.status.toLowerCase()}`}>{r.status === "OPEN" ? "Active" : r.status === "CLOSED" ? "Ended" : r.status === "DRAFT" ? "Draft" : "Upcoming"}</span></div><p>{r.role}{r.tasks.length > 0 && ` · ${r.tasks.slice(0, 2).join(" · ")}`}{r.tasks.length > 2 ? ` +${r.tasks.length - 2}` : ""}</p>{dateLabel(r.end_date) && <small>Deadline · {dateLabel(r.end_date)}</small>}</div><ArrowRight size={17} /></Link>)}</div> : <div className="db-empty"><Trophy size={28} /><h3>{filter === "Drafts" ? "No drafts to continue" : filter === "Ended" ? "No ended competitions" : "No competitions here yet"}</h3><p>{filter === "Current" ? "Browse competitions to join, or create your own." : "Choose another filter to see your work."}</p><Link className="db-text-link" to="/competitions">Explore competitions <ArrowRight size={15} /></Link></div>}
            </section>
            <aside className="db-side">
              {data.actions.length > 0 && <section className="db-panel"><div className="db-panel-head"><h2>Needs attention</h2><span className="db-count">{data.actions.length}</span></div>{data.actions.map(a => <Link className="db-action" key={a.id} to={a.href}><div><h3>{a.title}</h3><p>{a.detail}</p></div><ArrowUpRight size={17} /></Link>)}</section>}
              {data.deadlines.length > 0 && <section className="db-panel"><div className="db-panel-head"><div><h2>Upcoming deadlines</h2><p>Within the next 14 days</p></div><Clock size={18} /></div>{data.deadlines.map(d => <Link className="db-action" key={d.id} to={d.href}><div><h3>{d.title}</h3><p>{dateLabel(d.end_date)}</p></div><span className={`db-days ${d.days_left <= 3 ? "is-urgent" : ""}`}>{d.days_left === 0 ? "Today" : `${d.days_left}d left`}</span></Link>)}</section>}
              <section className="db-panel"><div className="db-panel-head"><h2>Explore the platform</h2></div>{[["/competitions", "Find a competition", "Discover opportunities to contribute"], ["/datasets", "Explore datasets", "Browse available datasets"], ["/teams", "Your teams", "Collaborate and manage invitations"]].map(([path, title, detail]) => <Link className="db-action" to={path} key={path}><div><h3>{title}</h3><p>{detail}</p></div><ArrowUpRight size={17} /></Link>)}</section>
            </aside>
          </div>
        </>}
      </main>
    </div>
  </div>;
}
