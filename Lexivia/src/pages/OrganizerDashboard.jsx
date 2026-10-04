import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import TeamsModal from "../components/organizer/TeamsModal";
import JoinRequestsModal from "../components/organizer/JoinRequestsModal";
import SubmissionsModal from "../components/organizer/SubmissionsModal";
import DataModal from "../components/organizer/DataModal";
import { pretty } from "../components/organizer/format";
import "../styles/OrganizerDashboard.css";

const API = "http://127.0.0.1:8000";

function money(value) {
    if (value === null || value === undefined || value === "") return "TBD";
    return `$${Number(value).toLocaleString()}`;
}

function getToken() {
    return (
        localStorage.getItem("token") ||
        localStorage.getItem("access_token") ||
        localStorage.getItem("jwt")
    );
}

function authHeader() {
    const token = getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
}

function fmtScore(value) {
    if (value === null || value === undefined) return "—";
    const n = Number(value);
    if (Number.isNaN(n)) return "—";
    return n.toFixed(4);
}

function TopPerformersPanel({ competitionId }) {
    const navigate = useNavigate();

    const [leaderboard, setLeaderboard] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchLeaderboard = useCallback(
        async (silent = false) => {
            if (!silent) setLoading(true);
            setError("");

            try {
                const res = await fetch(`${API}/competitions/${competitionId}/leaderboard-rich`, {
                    headers: authHeader(),
                });

                if (res.status === 401) {
                    setError("Session expired. Please log in again.");
                    return;
                }

                const data = await res.json();

                if (!res.ok) {
                    throw new Error(data.detail || "Could not load leaderboard.");
                }

                setLeaderboard(data);
            } catch (err) {
                setError(err.message || "Could not load leaderboard.");
            } finally {
                if (!silent) setLoading(false);
            }
        },
        [competitionId]
    );

    useEffect(() => {
        fetchLeaderboard();

        const interval = setInterval(() => {
            fetchLeaderboard(true);
        }, 30000);

        return () => clearInterval(interval);
    }, [fetchLeaderboard]);

    const entries = leaderboard?.entries ?? [];
    const topEntries = entries.slice(0, 3);
    const primaryMetric = leaderboard?.primary_metric || "Score";

    return (
        <div className="panel top-performers-panel">
            <div className="section-row">
                <h2>Top Performers</h2>
                <span>{entries.length} ranked</span>
            </div>

            {loading ? (
                <div className="empty-state">
                    <strong>Loading leaderboard...</strong>
                    <p>Fetching latest validated submissions.</p>
                </div>
            ) : error ? (
                <div className="empty-state">
                    <strong>Could not load leaderboard</strong>
                    <p>{error}</p>
                </div>
            ) : topEntries.length === 0 ? (
                <div className="empty-state">
                    <strong>No leaderboard yet</strong>
                    <p>Top teams will appear after model submissions are validated.</p>
                </div>
            ) : (
                <div className="top-performers-list">
                    {topEntries.map((entry, index) => {
                        const rank = entry.rank ?? index + 1;
                        const name = entry.team_name || entry.user_name || "Unknown participant";

                        return (
                            <div className="top-performer-card" key={entry.submission_id || rank}>
                                <div className="top-performer-left">
                                    <span className={`top-rank top-rank-${rank}`}>#{rank}</span>

                                    <div>
                                        <strong>{name}</strong>
                                        <p>
                                            {entry.team_name
                                                ? `Submitted by ${entry.user_name || "Unknown"}`
                                                : "Solo participant"}
                                        </p>
                                    </div>
                                </div>

                                <div className="top-performer-score">
                                    <strong>{fmtScore(entry.score)}</strong>
                                    <span>{primaryMetric}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {entries.length > 0 && (
                <div className="leaderboard-mini-footer">
                    <span>Best score: {fmtScore(entries[0]?.score)}</span>
                    <span>Updated automatically</span>
                </div>
            )}

            <button
                className="full-btn"
                type="button"
                onClick={() => navigate(`/competitions/${competitionId}/leaderboard`)}
            >
                View Full Leaderboard
            </button>
        </div>
    );
}

function OrganizerDashboard() {
    const { competitionId } = useParams();
    const navigate = useNavigate();

    const [competition, setCompetition] = useState(null);
    const [monitoring, setMonitoring] = useState(null);
    const [loading, setLoading] = useState(true);

    const [datasets, setDatasets] = useState([]);
    const [, setDatasetsLoading] = useState(false);

    const [joinRequests, setJoinRequests] = useState([]);
    const [requestsLoading, setRequestsLoading] = useState(false);

    const [teamsData, setTeamsData] = useState(null);
    const [teamsLoading, setTeamsLoading] = useState(false);

    const [submissions, setSubmissions] = useState([]);
    const [submissionsLoading, setSubmissionsLoading] = useState(false);
    // which detail view is open: teams | people | requests | data | submissions | null
    const [panel, setPanel] = useState(null);

    const token = getToken();

    const fetchTeams = useCallback(async () => {
        if (!token) return;

        setTeamsLoading(true);

        try {
            const res = await fetch(`${API}/competitions/${competitionId}/teams`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            if (!res.ok) {
                throw new Error("Could not load teams");
            }

            const data = await res.json();
            setTeamsData(data);
        } catch (error) {
            console.error(error);
            setTeamsData(null);
        } finally {
            setTeamsLoading(false);
        }
    }, [competitionId, token]);

    const fetchSubmissions = useCallback(async () => {
        if (!token) return;

        setSubmissionsLoading(true);

        try {
            const res = await fetch(`${API}/competitions/${competitionId}/submissions`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            if (!res.ok) {
                throw new Error("Could not load submissions");
            }

            const data = await res.json();
            setSubmissions(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error(error);
            setSubmissions([]);
        } finally {
            setSubmissionsLoading(false);
        }
    }, [competitionId, token]);

    const fetchDatasets = useCallback(async () => {
        if (!token) return;

        setDatasetsLoading(true);

        try {
            const res = await fetch(`${API}/competitions/${competitionId}/datasets`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            if (!res.ok) {
                throw new Error("Could not load datasets");
            }

            const data = await res.json();
            setDatasets(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error(error);
            setDatasets([]);
        } finally {
            setDatasetsLoading(false);
        }
    }, [competitionId, token]);

    const fetchJoinRequests = useCallback(async () => {
        if (!token) return;

        setRequestsLoading(true);

        try {
            const res = await fetch(`${API}/competitions/${competitionId}/join-requests`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            if (res.ok) {
                const data = await res.json();
                setJoinRequests(Array.isArray(data) ? data : []);
            }
        } catch (error) {
            console.error(error);
        } finally {
            setRequestsLoading(false);
        }
    }, [competitionId, token]);

    const handleJoinRequestAction = async (requestId, action) => {
        try {
            const res = await fetch(
                `${API}/competitions/${competitionId}/join-requests/${requestId}/${action}`,
                {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            );

            if (!res.ok) {
                const e = await res.json();
                throw new Error(e.detail || "Action failed");
            }

            setJoinRequests((prev) => prev.filter((r) => r.id !== requestId));
            if (action === "approve") {
                fetchTeams();
                fetch(`${API}/competitions/${competitionId}/monitoring`, { headers: authHeader() })
                    .then((r) => r.json()).then(setMonitoring).catch(() => {});
            }
        } catch (error) {
            alert(error.message);
        }
    };

    async function handleDeleteCompetition() {
        const confirmDelete = window.confirm("Are you sure you want to delete this competition?");

        if (!confirmDelete) return;

        try {
            const res = await fetch(`${API}/competitions/${competitionId}`, {
                method: "DELETE",
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });

            if (!res.ok) {
                const error = await res.json();
                throw new Error(error.detail || "Delete failed");
            }

            alert("Competition deleted successfully.");
            navigate("/competitions?tab=organizing");
        } catch (error) {
            console.error(error);
            alert(error.message || "Could not delete competition.");
        }
    }

    useEffect(() => {
        if (!token) {
            navigate("/login");
            return;
        }

        async function loadDashboard() {
            try {
                const [competitionRes, monitoringRes] = await Promise.all([
                    fetch(`${API}/competitions/${competitionId}`, {
                        headers: {
                            Authorization: `Bearer ${token}`,
                        },
                    }),
                    fetch(`${API}/competitions/${competitionId}/monitoring`, {
                        headers: {
                            Authorization: `Bearer ${token}`,
                        },
                    }),
                ]);

                if (!competitionRes.ok) {
                    throw new Error("Competition not found");
                }

                const competitionData = await competitionRes.json();
                const monitoringData = await monitoringRes.json();

                if (monitoringData.is_organizer !== true) {
                    alert("Only the organizer can access this dashboard.");
                    navigate(`/competitions/${competitionId}`);
                    return;
                }

                setCompetition(competitionData);
                setMonitoring(monitoringData);

                fetchDatasets();
                fetchJoinRequests();
                fetchTeams();
                fetchSubmissions();
            } catch (error) {
                console.error(error);
                alert("Could not load organizer dashboard.");
                navigate("/competitions");
            } finally {
                setLoading(false);
            }
        }

        loadDashboard();
    }, [competitionId, navigate, token, fetchDatasets, fetchJoinRequests, fetchTeams, fetchSubmissions]);

    useEffect(() => {
        if (!token) return;

        const interval = setInterval(() => {
            fetch(`${API}/competitions/${competitionId}/monitoring`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            })
                .then((res) => res.json())
                .then(setMonitoring)
                .catch(() => {});
        }, 10000);

        return () => clearInterval(interval);
    }, [competitionId, token]);

    const timelineItems = useMemo(() => {
        const phases = competition?.phases_enabled ? (competition?.task_config?.phases || []) : [];

        if (phases.length > 0) {
            return phases
                .slice()
                .sort((a, b) => (a.order || 0) - (b.order || 0))
                .map((phase) => ({
                    title: phase.name,
                    detail: phase.durationDays
                        ? `${phase.durationDays} day${phase.durationDays === 1 ? "" : "s"}`
                        : "Duration not set",
                }));
        }

        return [
            { title: "Submission Open", detail: competition?.start_date || "Not set" },
            { title: "Model Validation", detail: competition?.validation_date || "Not set" },
            { title: "Final Leaderboard", detail: competition?.freeze_date || "Not set" },
            { title: "Competition End", detail: competition?.end_date || "Not set" },
        ];
    }, [competition]);

    if (loading) {
        return (
            <div className="organizer-layout">
                <Sidebar />
                <main className="organizer-main">
                    <p className="organizer-loading">Loading organizer dashboard...</p>
                </main>
            </div>
        );
    }

    if (!competition || !monitoring) return null;

    const manual = competition.join_method === "manual";
    const pending = joinRequests.length;
    const tasks = competition.tasks || [];
    const assets = competition.assets || [];
    const cfg = competition.task_config || {};
    const skills = (() => {
        try { return JSON.parse(competition.required_skills || "[]"); } catch { return []; }
    })();
    const skillRules = cfg.team_requirements?.skill_members || {};
    const targetOf = (t) =>
        t.target?.type === "SAMPLE" ? "the whole sample"
        : t.target?.type === "TASK_OUTPUT" ? `the output of ${tasks.find((x) => x.key === t.target.ref)?.name || "?"}`
        : assets.find((a) => a.key === t.target?.ref)?.name || "an asset";

    const cards = [
        { key: "people", label: "Participants", value: monitoring.participants_count ?? 0, note: "click to view everyone", open: "people" },
        { key: "teams", label: "Teams", value: monitoring.teams_count ?? 0, note: `Places: ${monitoring.max_teams || "unlimited"}`, open: "teams" },
        ...(manual ? [{ key: "requests", label: "Join requests", value: pending, note: pending ? "waiting for review" : "all reviewed", open: "requests", alert: pending > 0 }] : []),
        { key: "data", label: "Samples", value: monitoring.samples_count ?? 0, note: "collection & annotation", open: "data" },
        { key: "subs", label: "Submissions", value: monitoring.submissions_count ?? 0, note: monitoring.leaderboard_status, open: "submissions" },
        { key: "prize", label: "Prize pool", value: money(competition.prize_pool), note: `Ends ${competition.end_date || "not set"}` },
    ];

    return (
        <div className="organizer-layout">
            <Sidebar />

            <main className="organizer-main">
                <section className="organizer-header">
                    <div>
                        <button className="back-btn" type="button" onClick={() => navigate("/competitions?tab=organizing")}>
                            ← Back to Competitions
                        </button>
                        <div className="organizer-title-row">
                            <h1>{competition.title}</h1>
                            <span className="badge badge-open">{competition.status}</span>
                            <span className="badge badge-organizing">ORGANIZING</span>
                        </div>
                        <p>Manage participants, data and annotation, and track progress.</p>
                    </div>

                    <div className="organizer-actions">
                        <button type="button" onClick={() => navigate(`/competitions/${competitionId}`)}>Public page</button>
                        <button type="button" onClick={() => navigate(`/edit-competition/${competitionId}`, { state: { competition } })}>
                            Edit Competition
                        </button>
                        <button type="button" className="danger" onClick={handleDeleteCompetition}>Delete</button>
                    </div>
                </section>

                {pending > 0 && (
                    <button type="button" className="attention-banner" onClick={() => setPanel("requests")}>
                        {pending} join request{pending === 1 ? "" : "s"} waiting for your review →
                    </button>
                )}

                <section className="stat-grid">
                    {cards.map((c) => (
                        <button
                            key={c.key}
                            type="button"
                            disabled={!c.open}
                            className={`stat-card ${c.open ? "clickable" : ""} ${c.alert ? "stat-alert" : ""}`}
                            onClick={() => c.open && setPanel(c.open)}
                        >
                            <span>{c.label.toUpperCase()}</span>
                            <strong>{c.value}</strong>
                            <p>{c.note}</p>
                        </button>
                    ))}
                </section>

                <section className="organizer-content-grid">
                    <div className="panel large-panel">
                        <h2>Competition Overview</h2>
                        <p className="overview-text">{competition.description}</p>

                        <div className="setup-sections">
                            <details className="setup-section" open>
                                <summary>Sample structure &amp; tasks <em>{assets.length} asset(s) · {tasks.length} task(s)</em></summary>
                                {assets.length === 0 && tasks.length === 0 ? (
                                    <p className="detail-empty">No sample structure defined. Edit the competition to add assets and tasks.</p>
                                ) : (
                                    <>
                                        <div className="chip-row">
                                            {assets.map((a) => <span key={a.key} className="chip">{a.name} · {a.type}</span>)}
                                        </div>
                                        <ul className="task-list">
                                            {tasks.map((t) => (
                                                <li key={t.key}>
                                                    <b>{t.name}</b>
                                                    <span>{pretty(t.type)} · applies to {targetOf(t)}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </>
                                )}
                            </details>

                            <details className="setup-section">
                                <summary>Joining &amp; eligibility <em>{manual ? "manual approval" : "automatic"}</em></summary>
                                <ul className="task-list">
                                    <li><b>Team size</b><span>{competition.min_members || competition.max_members
                                        ? `${competition.min_members || 1}–${competition.max_members || "any"} members`
                                        : "No requirement"}</span></li>
                                    {skills.map((s) => (
                                        <li key={s}><b>{s}</b><span>{skillRules[s] === "all" ? "Every member needs it" : skillRules[s] > 1 ? `At least ${skillRules[s]} members need it` : "At least one member needs it"}</span></li>
                                    ))}
                                    {competition.tracks_enabled && (
                                        <li><b>Tracks</b><span>{(cfg.tracks || []).map((t) => t.name).join(", ") || "None"} — participants must choose one</span></li>
                                    )}
                                </ul>
                            </details>

                            <details className="setup-section">
                                <summary>Evaluation <em>{competition.primary_metric || "not selected"}</em></summary>
                                <p className="sub">Primary: {competition.primary_metric || "Not selected"} · Secondary: {competition.secondary_metric || "Not selected"}</p>
                            </details>

                            <details className="setup-section">
                                <summary>{competition.phases_enabled ? "Phases" : "Timeline"}</summary>
                                <ul className="task-list">
                                    {timelineItems.map((item, index) => (
                                        <li key={index}><b>{item.title}</b><span>{item.detail}</span></li>
                                    ))}
                                </ul>
                            </details>
                        </div>
                    </div>

                    <TopPerformersPanel competitionId={competitionId} />
                </section>
            </main>

            {(panel === "teams" || panel === "people") && (
                <TeamsModal competition={competition} teamsData={teamsData} loading={teamsLoading}
                    initialTab={panel === "people" ? "people" : "teams"} onClose={() => setPanel(null)} />
            )}
            {panel === "requests" && (
                <JoinRequestsModal requests={joinRequests} loading={requestsLoading}
                    onAction={handleJoinRequestAction} onClose={() => setPanel(null)} />
            )}
            {panel === "data" && (
                <DataModal competition={competition} competitionId={competitionId} monitoring={monitoring}
                    datasets={datasets} onClose={() => setPanel(null)} />
            )}
            {panel === "submissions" && (
                <SubmissionsModal submissions={submissions} loading={submissionsLoading} onClose={() => setPanel(null)} />
            )}
        </div>
    );
}

export default OrganizerDashboard;