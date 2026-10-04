import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import "../styles/CompetitionDetails.css";
import Topbar from "../components/Topbar";
import Sidebar from "../components/Sidebar";
import JoinCompetitionModal from "../components/JoinCompetitionModal";

const API = "http://127.0.0.1:8000";

function safeJson(value, fallback = []) {
    try {
        if (!value) return fallback;
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : fallback;
    } catch {
        return fallback;
    }
}

function money(value) {
    if (value === null || value === undefined || value === "") return "TBD";
    if (String(value).startsWith("$")) return value;
    return `$${Number(value).toLocaleString()}`;
}

function fmtScore(value) {
    if (value === null || value === undefined) return "—";
    const n = Number(value);
    if (Number.isNaN(n)) return "—";
    return n.toFixed(4);
}

function complexityText(level) {
    if (level === 0) return "Level 1: Basic Text Classification";
    if (level === 1) return "Level 2: Intermediate NER";
    if (level === 2) return "Level 3: Advanced Semantic Mapping";
    if (level === 3) return "Level 4: Expert Multi-Task Learning";
    return "Level not selected";
}

function getToken() {
    return localStorage.getItem("token");
}

function authHeader() {
    const token = getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
}

function CompetitionDetails() {
    const { competitionId } = useParams();
    const navigate = useNavigate();

    const [competition, setCompetition] = useState(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState("overview");

    const [monitoring, setMonitoring] = useState(null);
    const [isJoined, setIsJoined] = useState(false);
    const [showJoin, setShowJoin] = useState(false);
    const [joinRules, setJoinRules] = useState(null);
    const [hasPendingRequest, setHasPendingRequest] = useState(false);


    const [datasets, setDatasets] = useState([]);
    const [datasetsLoading, setDatasetsLoading] = useState(false);

    const [leaderboard, setLeaderboard] = useState([]);
    const [leaderboardLoading, setLeaderboardLoading] = useState(false);


    const [tracks, setTracks] = useState([]);
    const [tracksLoading, setTracksLoading] = useState(false);

    useEffect(() => {
        window.scrollTo(0, 0);

        const token = getToken();

        if (!token) {
            navigate("/login");
            return;
        }

        fetch(`${API}/competitions/${competitionId}`, {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        })
            .then((res) => {
                if (res.status === 401) {
                    navigate("/login");
                    return null;
                }

                if (!res.ok) {
                    throw new Error("Competition not found");
                }

                return res.json();
            })
            .then((data) => {
                if (!data) return;

                setCompetition(data);
                setHasPendingRequest(Boolean(data.has_pending_request));
            })
            .catch((err) => {
                console.error(err);
                alert("Competition not found");
                navigate("/competitions");
            })
            .finally(() => setLoading(false));
    }, [competitionId, navigate]);

    useEffect(() => {
        const token = getToken();

        if (!token) return;

        fetch(`${API}/competitions/${competitionId}/monitoring`, {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        })
            .then((res) => {
                if (!res.ok) throw new Error("Could not load monitoring");
                return res.json();
            })
            .then((data) => {
                setMonitoring(data);

                if (data.user_role === "organizer") {
                    setIsJoined(false);
                }

                if (data.user_role === "participant") {
                    setIsJoined(true);
                }
            })
            .catch((err) => console.error("Monitoring fetch error:", err));
    }, [competitionId]);

    useEffect(() => {
        const token = getToken();

        if (!token) return;

        fetch(`${API}/competitions/${competitionId}/is-joined`, {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        })
            .then((res) => {
                if (!res.ok) throw new Error("Could not check joined status");
                return res.json();
            })
            .then((data) => {
                if (data.user_role === "organizer") {
                    setIsJoined(false);
                } else {
                    setIsJoined(data.joined === true);
                }
            })
            .catch((err) => console.error("Joined check error:", err));
    }, [competitionId]);

    useEffect(() => {
        const token = getToken();

        if (!token) return;

        setDatasetsLoading(true);

        fetch(`${API}/competitions/${competitionId}/datasets`, {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        })
            .then((res) => {
                if (!res.ok) throw new Error("Could not load datasets");
                return res.json();
            })
            .then((data) => {
                setDatasets(Array.isArray(data) ? data : []);
            })
            .catch((err) => {
                console.error("Datasets fetch error:", err);
                setDatasets([]);
            })
            .finally(() => setDatasetsLoading(false));
    }, [competitionId]);

    useEffect(() => {
        const token = getToken();

        if (!token) return;

        setLeaderboardLoading(true);

        fetch(`${API}/competitions/${competitionId}/leaderboard`, {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        })
            .then((res) => {
                if (!res.ok) throw new Error("Could not load leaderboard");
                return res.json();
            })
            .then((data) => {
                setLeaderboard(Array.isArray(data) ? data : []);
            })
            .catch((err) => {
                console.error("Leaderboard fetch error:", err);
                setLeaderboard([]);
            })
            .finally(() => setLeaderboardLoading(false));
    }, [competitionId]);

    // The organizer's team-eligibility rules (size, skills, places) for the Teams tab.
    useEffect(() => {
        if (activeTab !== "teams" || joinRules) return;
        fetch(`${API}/competitions/${competitionId}/join-options`, { headers: authHeader() })
            .then((res) => (res.ok ? res.json() : null))
            .then((d) => d && setJoinRules(d.rules))
            .catch(() => {});
    }, [activeTab, competitionId, joinRules]);

    useEffect(() => {
        const token = getToken();

        if (!token || !competition?.tracks_enabled) return;

        setTracksLoading(true);

        fetch(`${API}/competitions/${competitionId}/tracks`, {
            headers: { Authorization: `Bearer ${token}` },
        })
            .then((res) => {
                if (!res.ok) throw new Error("Could not load tracks");
                return res.json();
            })
            .then((data) => setTracks(Array.isArray(data.tracks) ? data.tracks : []))
            .catch((err) => {
                console.error("Tracks fetch error:", err);
                setTracks([]);
            })
            .finally(() => setTracksLoading(false));
    }, [competitionId, competition?.tracks_enabled]);

    const taskConfig = useMemo(() => competition?.task_config || {}, [competition]);
    const phases = useMemo(() => taskConfig.phases || [], [taskConfig]);
    const dataCollectionCfg = useMemo(() => taskConfig.data_collection || {}, [taskConfig]);
    const licenseCfg = useMemo(() => taskConfig.license || {}, [taskConfig]);
    const evaluationCfg = useMemo(() => taskConfig.evaluation_scoring || {}, [taskConfig]);

    const requiredSkills = useMemo(() => {
        return safeJson(competition?.required_skills, []);
    }, [competition]);

    // One join flow: the dialog lets the user join individually or as a team (eligible teams only),
    // choose a track when the competition has tracks, and agree to the rules.
    const handleJoined = (result) => {
        setShowJoin(false);
        if (result?.status === "pending") {
            setHasPendingRequest(true);
            return;
        }
        setIsJoined(true);
        navigate(`/competitions/${competitionId}/data-collection`);
    };

    if (loading) return <div className="details-loading">Loading competition...</div>;
    if (!competition) return null;

    const prize =
        competition.prize_pool !== null && competition.prize_pool !== undefined
            ? money(competition.prize_pool)
            : competition.stat1_label === "REWARD"
                ? competition.stat1_value
                : "TBD";

    const normalizedStatus = String(competition.status || "").toUpperCase();
    const isOpen = normalizedStatus === "OPEN";

    const userIsOrganizer =
        monitoring?.is_organizer === true ||
        competition.is_organizer === true ||
        competition.user_role === "organizer";

    const userIsParticipant =
        isJoined ||
        monitoring?.user_role === "participant" ||
        competition.user_role === "participant";

    const topLeaderboardEntry = leaderboard?.[0];

    return (
        <div className="details-shell">
            <Sidebar />

            <div className="details-page">
                <Topbar />

                <main className="details-main">
                    <section className="details-hero">
                        <button
                            type="button"
                            className="back-button"
                            onClick={() => {
                                if (window.history.length > 1) {
                                    navigate(-1);
                                } else {
                                    navigate("/competitions");
                                }
                            }}
                        >
                            ← Back to Competitions
                        </button>

                        <div>
                            <div className="details-meta">
                                <span className="requirement-badge">
                                    {normalizedStatus}
                                </span>

                                <span>Competition ID: {competition.id}</span>
                            </div>

                            <h1>{competition.title}</h1>

                            <div className="details-dates">
                                <span>▣ Started {competition.start_date || "Not set"}</span>
                                <span>▣ Ends {competition.end_date || "Not set"}</span>
                                {competition.my_track_id && (
                                    <span>
                                        ▣ Your track:{" "}
                                        {(tracks.find((t) => String(t.id) === String(competition.my_track_id)) || {}).name || competition.my_track_id}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="details-hero-actions">
                            <div className="prize-card">
                                <span>TOTAL PRIZE POOL</span>
                                <strong>{prize}</strong>
                            </div>

                            {userIsOrganizer ? (
                                <button
                                    className="organizer-badge clickable"
                                    onClick={() => navigate(`/competitions/${competitionId}/organizer`)}
                                >
                                    Check Dashboard →
                                </button>
                            ) : userIsParticipant && isOpen ? (
                                <button
                                    className="organizer-badge clickable"
                                    onClick={() => navigate(`/competitions/${competitionId}/data-collection`)}
                                >
                                    Check Competition →
                                </button>
                            ) : userIsParticipant && !isOpen ? (
                                <button
                                    type="button"
                                    className="join-btn"
                                    disabled
                                    style={{
                                        opacity: 0.75,
                                        cursor: "not-allowed",
                                        background: "#6b7280",
                                    }}
                                >
                                    Competition {normalizedStatus}
                                </button>
                            ) : hasPendingRequest ? (
                                <button
                                    type="button"
                                    className="join-btn"
                                    disabled
                                    style={{
                                        opacity: 0.7,
                                        cursor: "not-allowed",
                                        background: "#f59e0b",
                                    }}
                                >
                                    ⏳ Request Pending…
                                </button>
                            ) : !isOpen ? (
                                <button
                                    type="button"
                                    className="join-btn"
                                    disabled
                                    style={{
                                        opacity: 0.75,
                                        cursor: "not-allowed",
                                        background: "#6b7280",
                                    }}
                                >
                                    Competition {normalizedStatus}
                                </button>
                            ) : (
                                <button type="button" className="join-btn" onClick={() => setShowJoin(true)}>
                                    {competition.join_method === "manual" ? "Request to Join →" : "Join Competition →"}
                                </button>
                            )}
                        </div>
                    </section>

                    <nav className="details-tabs">
                        <button
                            className={activeTab === "overview" ? "active" : ""}
                            onClick={() => setActiveTab("overview")}
                        >
                            Overview
                        </button>

                        <button
                            className={activeTab === "rules" ? "active" : ""}
                            onClick={() => setActiveTab("rules")}
                        >
                            Rules
                        </button>

                        <button
                            className={activeTab === "datasets" ? "active" : ""}
                            onClick={() => setActiveTab("datasets")}
                        >
                            Datasets
                        </button>

                        <button
                            className={activeTab === "leaderboard" ? "active" : ""}
                            onClick={() => setActiveTab("leaderboard")}
                        >
                            Leaderboard
                        </button>

                        <button
                            className={activeTab === "teams" ? "active" : ""}
                            onClick={() => setActiveTab("teams")}
                        >
                            Teams
                        </button>

                        {monitoring && monitoring.is_organizer === true && (
                            <button
                                type="button"
                                onClick={() => navigate(`/competitions/${competitionId}/organizer`)}
                            >
                                Manage competition →
                            </button>
                        )}
                    </nav>

                    {activeTab === "overview" && (
                        <div className="details-layout">
                            <div className="details-left">
                                <section className="overview-card">
                                    <h2>▣ Overview</h2>
                                    <p className="overview-text">{competition.description}</p>

                                    <div className="info-grid">
                                        <div className="info-box">
                                            <h3>EVALUATION METRICS</h3>

                                            <div className="metric-row">
                                                <span>Primary: {competition.primary_metric || "Not selected"}</span>

                                                <div className="metric-bar">
                                                    <div style={{ width: competition.primary_metric ? "82%" : "20%" }}></div>
                                                </div>
                                            </div>

                                            <div className="metric-row">
                                                <span>Secondary: {competition.secondary_metric || "Not selected"}</span>

                                                <div className="metric-bar small">
                                                    <div style={{ width: competition.secondary_metric ? "48%" : "20%" }}></div>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="info-box">
                                            <h3>CHALLENGE COMPLEXITY</h3>

                                            <div className="complexity-bars">
                                                {[0, 1, 2, 3].map((bar) => (
                                                    <span
                                                        key={bar}
                                                        className={bar <= (competition.complexity_level || 0) ? "" : "muted"}
                                                    ></span>
                                                ))}
                                            </div>

                                            <strong>{complexityText(competition.complexity_level)}</strong>

                                            <p>
                                                {requiredSkills.length > 0
                                                    ? `Required skills: ${requiredSkills.join(", ")}.`
                                                    : "No required skills specified."}
                                            </p>
                                        </div>

                                        <div className="info-box" style={{ gridColumn: "1 / -1" }}>
                                            <h3>SAMPLE &amp; TASKS</h3>

                                            {(competition.assets || []).length === 0 && (competition.tasks || []).length === 0 ? (
                                                <p>The organizer hasn't defined the sample structure yet.</p>
                                            ) : (
                                                <>
                                                    <strong>A sample contains</strong>
                                                    <div className="chip-row">
                                                        {(competition.assets || []).map((a) => (
                                                            <span key={a.key} className="chip">{a.name} · {a.type}</span>
                                                        ))}
                                                    </div>

                                                    <strong style={{ marginTop: 14 }}>Tasks</strong>
                                                    <ul className="task-list">
                                                        {(competition.tasks || []).map((t) => {
                                                            const target =
                                                                t.target?.type === "SAMPLE" ? "the whole sample"
                                                                : t.target?.type === "TASK_OUTPUT"
                                                                    ? `the output of “${(competition.tasks.find((x) => x.key === t.target.ref) || {}).name || t.target.ref}”`
                                                                    : (competition.assets.find((a) => a.key === t.target?.ref) || {}).name || "an asset";
                                                            return (
                                                                <li key={t.key}>
                                                                    <b>{t.name}</b>
                                                                    <span>{String(t.type).replace(/_/g, " ").toLowerCase()} · applies to {target}</span>
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </section>
                            </div>

                            <aside className="details-right">
                                <section className="side-card performers-card">
                                    <h3>TOP PERFORMERS</h3>

                                    <div className="performer first">
                                        <strong>{topLeaderboardEntry ? `0${topLeaderboardEntry.rank}` : "01"}</strong>

                                        <div>
                                            <b>{topLeaderboardEntry ? `Participant ${topLeaderboardEntry.user_id}` : "No submissions yet"}</b>
                                            <p>
                                                {competition.primary_metric || "Metric"}:{" "}
                                                {topLeaderboardEntry ? fmtScore(topLeaderboardEntry.score) : "pending"}
                                            </p>
                                        </div>

                                        <span>BEST</span>
                                    </div>

                                    <button type="button" onClick={() => setActiveTab("leaderboard")}>
                                        Full Leaderboard
                                    </button>
                                </section>

                                {phases.length > 0 ? (
                                    <section className="side-card timeline-card">
                                        <h3>PHASES</h3>

                                        {phases
                                            .slice()
                                            .sort((a, b) => (a.order || 0) - (b.order || 0))
                                            .map((phase, idx) => (
                                                <div
                                                    className={`timeline-item${idx === 0 ? " active" : ""}`}
                                                    key={phase.id || phase.name}
                                                >
                                                    <span></span>
                                                    <div>
                                                        <b>{phase.name}</b>
                                                        <p>
                                                            {phase.durationDays
                                                                ? `${phase.durationDays} day${phase.durationDays === 1 ? "" : "s"}`
                                                                : "Duration not set"}
                                                        </p>
                                                        {phase.description && <p>{phase.description}</p>}
                                                    </div>
                                                </div>
                                            ))}
                                    </section>
                                ) : (competition.validation_date || competition.freeze_date) ? (
                                    <section className="side-card timeline-card">
                                        <h3>TIMELINE</h3>

                                        <div className="timeline-item active">
                                            <span></span>
                                            <div>
                                                <b>Submissions Open</b>
                                                <p>{competition.start_date || "Not set"}</p>
                                            </div>
                                        </div>

                                        {competition.validation_date && (
                                            <div className="timeline-item">
                                                <span></span>
                                                <div>
                                                    <b>Model Validation Cutoff</b>
                                                    <p>{competition.validation_date}</p>
                                                </div>
                                            </div>
                                        )}

                                        {competition.freeze_date && (
                                            <div className="timeline-item">
                                                <span></span>
                                                <div>
                                                    <b>Final Leaderboard Freeze</b>
                                                    <p>{competition.freeze_date}</p>
                                                </div>
                                            </div>
                                        )}

                                        <div className="timeline-item">
                                            <span></span>
                                            <div>
                                                <b>Competition End</b>
                                                <p>{competition.end_date || "Not set"}</p>
                                            </div>
                                        </div>
                                    </section>
                                ) : null}

                                <section className="teams-card">
                                    <span>♙</span>
                                    <div>
                                        <strong>{competition.max_teams || "∞"}</strong>
                                        <p>Max Teams</p>
                                    </div>
                                </section>

                                {competition.tracks_enabled && (
                                    <section className="side-card timeline-card">
                                        <h3>TRACKS</h3>

                                        {tracksLoading && <p className="overview-text">Loading tracks…</p>}

                                        {!tracksLoading && tracks.length === 0 && (
                                            <p className="overview-text">No tracks configured.</p>
                                        )}

                                        {tracks.map((t) => (
                                            <div className="timeline-item" key={t.id}>
                                                <span></span>
                                                <div>
                                                    <b>
                                                        {t.name}
                                                        {t.active === false && " (removed — under minimum)"}
                                                    </b>
                                                    <p>
                                                        {t.team_count} / {t.min_teams} team{t.min_teams === 1 ? "" : "s"} minimum
                                                    </p>
                                                </div>
                                            </div>
                                        ))}
                                    </section>
                                )}
                            </aside>
                        </div>
                    )}

                    {activeTab === "rules" && (
                        <section className="overview-card">
                            <h2>▣ Rules</h2>
                            <p className="overview-text">
                                {competition.additional_rules || "No additional rules configured."}
                            </p>

                            <div className="info-grid">
                                <div className="info-box">
                                    <h3>TEAM RULES</h3>
                                    <p>Max teams: {competition.max_teams || "Unlimited"}</p>
                                    <p>Min members: {competition.min_members || "Not set"}</p>
                                    <p>Max members: {competition.max_members || "Not set"}</p>
                                </div>

                                <div className="info-box">
                                    <h3>SUBMISSION RULES</h3>
                                    <p>Max submissions/day: {competition.max_submissions_per_day || "Not set"}</p>
                                    <p>External data: {competition.allow_external_data ? "Allowed" : "Not allowed"}</p>
                                    <p>Pretrained models: {competition.allow_pretrained_models ? "Allowed" : "Not allowed"}</p>
                                    <p>Code sharing: {competition.require_code_sharing ? "Required" : "Not required"}</p>
                                </div>

                                {competition.data_collection_enabled && (
                                    <div className="info-box">
                                        <h3>DATA COLLECTION</h3>
                                        {(dataCollectionCfg.inputs || []).length > 0 ? (
                                            (dataCollectionCfg.inputs || []).map((inp) => (
                                                <p key={inp.name}>
                                                    {inp.name}: {inp.modality} · max {inp.max_length}
                                                    {inp.modality === "audio" ? "s" : " words"}
                                                </p>
                                            ))
                                        ) : (
                                            <p>No inputs configured.</p>
                                        )}
                                        <p>
                                            Allowed sources:{" "}
                                            {(dataCollectionCfg.allowed_source_types || []).join(", ") || "Not set"}
                                        </p>
                                        <p>Annotators per instance: {dataCollectionCfg.annotators_per_instance || "Not set"}</p>
                                        <p>
                                            Disagreement adjudication:{" "}
                                            {dataCollectionCfg.adjudication_enabled ? "Enabled" : "Disabled"}
                                        </p>
                                    </div>
                                )}

                                {competition.data_collection_enabled && licenseCfg.version && (
                                    <div className="info-box">
                                        <h3>DATA USAGE LICENSE</h3>
                                        <p>Version: {licenseCfg.version}</p>
                                        <p className="overview-text">{licenseCfg.text}</p>
                                    </div>
                                )}

                                <div className="info-box">
                                    <h3>EVALUATION SCORING</h3>
                                    <p>
                                        Mode:{" "}
                                        {evaluationCfg.mode === "data_quality_plus_model"
                                            ? "Data quality + model score"
                                            : "Standard (primary metric only)"}
                                    </p>
                                    {evaluationCfg.mode === "data_quality_plus_model" && (
                                        <>
                                            <p>Data quality weight: {evaluationCfg.data_quality_weight}%</p>
                                            <p>Model weight: {evaluationCfg.model_weight}%</p>
                                            {evaluationCfg.public_test_fraction != null && (
                                                <p>Held-out test fraction: {evaluationCfg.public_test_fraction}%</p>
                                            )}
                                        </>
                                    )}
                                    <p>Winners per track: {evaluationCfg.winners_per_track || 1}</p>
                                </div>
                            </div>
                        </section>
                    )}

                    {activeTab === "datasets" && (
                        <section className="datasets-card">
                            <div className="datasets-head">
                                <h2>▣ Available Datasets</h2>

                                <button
                                    type="button"
                                    onClick={() => navigate(`/competitions/${competitionId}/dataset-hub`)}
                                >
                                    View File Documentation
                                </button>
                            </div>

                            {datasetsLoading ? (
                                <div className="dataset-row">
                                    <div>
                                        <strong>Loading datasets…</strong>
                                        <p>Please wait while dataset files are fetched.</p>
                                    </div>
                                </div>
                            ) : datasets.length === 0 ? (
                                <div className="dataset-row">
                                    <div>
                                        <strong>{competition.datasets_count || 0} dataset file(s) configured</strong>
                                        <p>No dataset files are currently visible for this competition.</p>
                                    </div>
                                </div>
                            ) : (
                                datasets.map((dataset) => (
                                    <div className="dataset-row" key={dataset.id}>
                                        <div>
                                            <strong>{dataset.original_filename || "Dataset file"}</strong>
                                            <p>
                                                Type: {dataset.dataset_type || "Unknown"} · Uploaded:{" "}
                                                {dataset.uploaded_at || "Unknown date"}
                                            </p>
                                            {dataset.description && <p>{dataset.description}</p>}
                                        </div>

                                        <span>▣</span>
                                    </div>
                                ))
                            )}
                        </section>
                    )}

                    {activeTab === "leaderboard" && (
                        <section className="overview-card">
                            <h2>▣ Leaderboard</h2>

                            {leaderboardLoading ? (
                                <p className="overview-text">Loading leaderboard…</p>
                            ) : leaderboard.length === 0 ? (
                                <p className="overview-text">No model submissions yet.</p>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                    {leaderboard.map((entry) => (
                                        <div
                                            key={entry.submission_id || entry.rank}
                                            className="dataset-row"
                                        >
                                            <div>
                                                <strong>#{entry.rank} Participant {entry.user_id}</strong>
                                                <p>
                                                    Score: {fmtScore(entry.score)} · Metric:{" "}
                                                    {entry.metric_name || competition.primary_metric || "Score"}
                                                </p>
                                            </div>

                                            <span>{fmtScore(entry.score)}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    )}

                    {activeTab === "teams" && (
                        <section className="overview-card">
                            <h2>▣ Teams</h2>
                            <p className="overview-text">Places: {competition.max_teams || "Unlimited"}</p>
                            <p className="overview-text">Teams and participants so far: {monitoring?.teams_count ?? 0} / {monitoring?.participants_count ?? 0}</p>

                            <div className="info-box" style={{ marginTop: 20 }}>
                                <h3>WHO CAN JOIN</h3>
                                {!joinRules ? (
                                    <p>Loading requirements…</p>
                                ) : (
                                    <ul className="task-list">
                                        <li>
                                            <b>Participation</b>
                                            <span>
                                                {joinRules.requires_team
                                                    ? `Teams only — ${joinRules.team_size}`
                                                    : joinRules.allows_team
                                                        ? `Individuals, or teams${joinRules.team_size ? ` of ${joinRules.team_size.replace("exactly ", "")}` : ""}`
                                                        : "Individuals only"}
                                            </span>
                                        </li>
                                        {joinRules.skills.map((r) => (
                                            <li key={r.skill}><b>{r.skill}</b><span>{r.text}</span></li>
                                        ))}
                                        <li>
                                            <b>Joining</b>
                                            <span>{joinRules.join_method === "manual" ? "Reviewed by the organizer" : "Automatic when requirements are met"}</span>
                                        </li>
                                    </ul>
                                )}
                            </div>
                        </section>
                    )}
                </main>
            </div>

            {showJoin && (
                <JoinCompetitionModal
                    competitionId={competitionId}
                    competitionTitle={competition.title}
                    onClose={() => setShowJoin(false)}
                    onJoined={handleJoined}
                />
            )}
        </div>
    );
}

export default CompetitionDetails;