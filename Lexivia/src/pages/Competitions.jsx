import { useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import Topbar from "../components/Topbar";
import "../styles/Competitions.css";
import {
  BarChart3,
  FileText,
  Languages,
  Tags,
  MessageSquare,
  Trophy,
  Mic,
  Pencil,
} from "lucide-react";

const PAGE_SIZE = 10;

const ALL_TASKS = "ALL TASKS";
const TASK_FILTER_KEY = "competitions_taskType";

// Fallback label if the registry hasn't loaded: "SPAN_ANNOTATION" -> "Span annotation".
function prettyTaskType(type) {
  const t = String(type || "").replace(/_/g, " ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function normalizeTaskIconKey(type) {
  return String(type || "GENERAL")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

// Icons/tones for the system's generic task types (services/task_registry.py).
const TASK_ICONS = {
  TRANSCRIPTION: Mic,
  CLASSIFICATION: Tags,
  SPAN_ANNOTATION: BarChart3,
  TRANSLATION: Languages,
  SUMMARIZATION: FileText,
  QUESTION_ANSWERING: MessageSquare,
  FREE_TEXT: Pencil,
  GENERAL: Trophy,
};

function taskTone(type) {
  const key = normalizeTaskIconKey(type);
  const tones = {
    TRANSCRIPTION: { bg: "#fce4ec", color: "#ad1457" },
    CLASSIFICATION: { bg: "#eef3ff", color: "#3b5bdb" },
    SPAN_ANNOTATION: { bg: "#fff0f6", color: "#c2255c" },
    TRANSLATION: { bg: "#e6fcf5", color: "#0ca678" },
    SUMMARIZATION: { bg: "#e8f5e9", color: "#2e7d32" },
    QUESTION_ANSWERING: { bg: "#f3f0ff", color: "#7048e8" },
    FREE_TEXT: { bg: "#fff9db", color: "#e67700" },
  };
  return tones[key] || { bg: "#f1f3f5", color: "#495057" };
}

function CompetitionTaskIcon({ type }) {
  const Icon = TASK_ICONS[normalizeTaskIconKey(type)] || Trophy;
  const tone = taskTone(type);

  return (
    <span
      className="competition-task-icon"
      style={{ background: tone.bg, color: tone.color }}
      aria-hidden="true"
    >
      <Icon size={18} strokeWidth={2.35} />
    </span>
  );
}

// A competition can contain several tasks: show up to three icons and the first
// two task names, with "+N" for the rest (the full list is in the tooltip).
function CompetitionTasks({ types, labelOf }) {
  const list = Array.isArray(types) ? types : [];
  const shown = list.slice(0, 3);
  const names = list.map(labelOf);
  const text =
    list.length === 0
      ? "General"
      : names.slice(0, 2).join(" · ") + (list.length > 2 ? ` +${list.length - 2}` : "");

  return (
    <div className="competition-category-wrap" title={names.join(", ")}>
      <span className="competition-task-icon-stack">
        {(shown.length ? shown : ["GENERAL"]).map((t) => (
          <CompetitionTaskIcon key={t} type={t} />
        ))}
      </span>
      <span className="competition-category">{text}</span>
    </div>
  );
}

function normalizeStatus(status) {
  return String(status || "").trim().toUpperCase();
}

function normalizeRole(role) {
  const clean = String(role || "none").trim().toLowerCase();

  if (clean === "organizer") return "organizer";
  if (clean === "participant") return "participant";

  return "none";
}

function getCardAction(item, navigate) {
  const status = normalizeStatus(item.status);
  const role = normalizeRole(item.user_role);

  // Organizers always land on the Organizer Dashboard for their own
  // competitions — whether it's a draft, upcoming, open, or closed. This
  // check must run before the status check below, otherwise a non-OPEN
  // competition (including a draft the organizer hasn't published yet)
  // would incorrectly send the organizer to the participant-facing
  // "See Details" page instead.
  if (role === "organizer") {
    return {
      label: "View →",
      className: "go-btn go-btn--organizer",
      onClick: () => navigate(`/competitions/${item.id}/organizer`),
    };
  }

  // Only OPEN competitions should allow View / Contribute / Join actions.
  // CLOSED, ENDED, UPCOMING, or unknown statuses should only show details.
  if (status !== "OPEN") {
    return {
      label: "See Details →",
      className: "go-btn go-btn--closed-view",
      onClick: () => navigate(`/competitions/${item.id}`),
    };
  }

  if (role === "participant") {
    return {
      label: "Contribute →",
      className: "go-btn go-btn--participant",
      onClick: () => navigate(`/competitions/${item.id}/data-collection`),
    };
  }

  return {
    label: "Join →",
    className: "go-btn go-btn--join",
    onClick: () => navigate(`/competitions/${item.id}`),
  };
}

function RoleChip({ role }) {
  const normalizedRole = normalizeRole(role);

  if (normalizedRole === "none") return null;

  const styles = {
    organizer: {
      background: "#fff0e6",
      color: "#b85200",
    },
    participant: {
      background: "#e8f5e9",
      color: "#2e7d32",
    },
  };

  const labels = {
    organizer: "ORGANIZING",
    participant: "PARTICIPATING",
  };

  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 700,
        padding: "2px 8px",
        borderRadius: 20,
        letterSpacing: "0.04em",
        ...styles[normalizedRole],
      }}
    >
      {labels[normalizedRole]}
    </span>
  );
}

function StatusChip({ status }) {
  const normalizedStatus = normalizeStatus(status);

  const statusClassMap = {
    OPEN: "open",
    CLOSED: "closed",
    ENDED: "closed",
    UPCOMING: "upcoming",
    DRAFT: "draft",
  };

  return (
    <span className={`competition-status ${statusClassMap[normalizedStatus] || "closed"}`}>
      {normalizedStatus || "UNKNOWN"}
    </span>
  );
}

function Competitions() {
  const navigate = useNavigate();
  const location = useLocation();

  const urlParams = new URLSearchParams(location.search);
  const urlSearch = urlParams.get("search") || "";

  const [sortOrder, setSortOrder] = useState(
    localStorage.getItem("competitions_sortOrder") || "newest"
  );

  const [competitions, setCompetitions] = useState([]);
  const [search, setSearch] = useState(urlSearch);
  const [searchInput, setSearchInput] = useState(urlSearch);

  // Filter by the generic task types defined in the system (any competition that
  // contains a task of that type matches, whatever else it contains).
  const [taskType, setTaskType] = useState(localStorage.getItem(TASK_FILTER_KEY) || ALL_TASKS);
  const [taskTypeOptions, setTaskTypeOptions] = useState([]);
  // A saved filter may no longer exist (older versions stored different values), so wait for the
  // registry to validate it before the first request instead of flashing an empty list.
  const [filtersReady, setFiltersReady] = useState(
    (localStorage.getItem(TASK_FILTER_KEY) || ALL_TASKS) === ALL_TASKS
  );

  const [tab, setTab] = useState("all");
  const [offset, setOffset] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const [viewMode, setViewMode] = useState(
    localStorage.getItem("competitions_viewMode") || "grid"
  );

  const token = localStorage.getItem("token");

  const authHeaders = useMemo(
    () => (token ? { Authorization: `Bearer ${token}` } : {}),
    [token]
  );

  useEffect(() => {
    if (!token) navigate("/login");
  }, [token, navigate]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // The filter options are the task types the system supports (not a hardcoded list).
  useEffect(() => {
    if (!token) return;
    fetch("http://127.0.0.1:8000/competition-schema", { headers: authHeaders })
      .then((res) => (res.ok ? res.json() : null))
      .then((schema) => {
        if (!schema) return;
        const options = (schema.task_types || []).map((t) => ({ value: t.value, label: t.label }));
        setTaskTypeOptions(options);
        // a value saved by an older version (e.g. TEXT_CLASSIFICATION) no longer exists
        setTaskType((cur) => (cur === ALL_TASKS || options.some((o) => o.value === cur) ? cur : ALL_TASKS));
      })
      .catch(() => setTaskTypeOptions([]))
      .finally(() => setFiltersReady(true));
  }, [token, authHeaders]);

  const labelOfTaskType = useMemo(() => {
    const byValue = Object.fromEntries(taskTypeOptions.map((o) => [o.value, o.label]));
    return (t) => byValue[t] || prettyTaskType(t);
  }, [taskTypeOptions]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const q = params.get("search") || "";

    setSearch(q);
    setSearchInput(q);
    setOffset(0);
  }, [location.search]);

  useEffect(() => {
    if (location.state?.refreshAll) {
      setTaskType(ALL_TASKS);
      setTab("all");
      setSearch("");
      setSearchInput("");
      setViewMode("grid");
      setOffset(0);
      setSortOrder("newest");

      localStorage.setItem(TASK_FILTER_KEY, ALL_TASKS);
      localStorage.setItem("competitions_sortOrder", "newest");
      localStorage.setItem("competitions_viewMode", "grid");

      navigate(location.pathname, {
        replace: true,
        state: {},
      });
    }
  }, [location, navigate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const cleanSearch = searchInput.trim();

      setOffset(0);
      setSearch(cleanSearch);

      navigate(
        cleanSearch
          ? `/competitions?search=${encodeURIComponent(cleanSearch)}`
          : "/competitions",
        { replace: true }
      );
    }, 350);

    return () => clearTimeout(timer);
  }, [searchInput, navigate]);

  useEffect(() => {
    if (!token || !filtersReady) return;

    const controller = new AbortController();

    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(offset),
      tab,
      sort: sortOrder,
    });

    if (search) params.append("search", search);

    // Matches competitions that contain a task of this type.
    if (taskType !== ALL_TASKS) {
      params.append("task_type", taskType);
    }

    setLoading(true);

    fetch(`http://127.0.0.1:8000/competitions?${params.toString()}`, {
      headers: authHeaders,
      signal: controller.signal,
    })
      .then((res) => {
        if (res.status === 401) {
          navigate("/login");
          return null;
        }

        if (!res.ok) {
          throw new Error("Failed to fetch competitions");
        }

        return res.json();
      })
      .then((data) => {
        if (!data) return;

        const safeData = Array.isArray(data) ? data : [];

        if (offset === 0) {
          setCompetitions(safeData);
          return;
        }

        setCompetitions((prev) => {
          const merged = [...prev, ...safeData];

          return merged.filter(
            (item, i, self) => i === self.findIndex((x) => x.id === item.id)
          );
        });
      })
      .catch((err) => {
        if (err.name === "AbortError") return;

        console.error("Competitions fetch error:", err);

        if (offset === 0) {
          setCompetitions([]);
        }
      })
      .finally(() => {
        setLoading(false);
      });

    return () => controller.abort();
  }, [token, authHeaders, search, taskType, tab, offset, sortOrder, navigate, filtersReady]);

  useEffect(() => {
    if (!token || !filtersReady) return;

    const controller = new AbortController();

    const params = new URLSearchParams({
      tab,
    });

    if (search) params.append("search", search);
    if (taskType !== ALL_TASKS) params.append("task_type", taskType);

    fetch(`http://127.0.0.1:8000/competitions/count?${params.toString()}`, {
      headers: authHeaders,
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch competitions count");
        return res.json();
      })
      .then((data) => {
        if (data) {
          setTotalCount(Number(data.count || 0));
        }
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        setTotalCount(0);
      });

    return () => controller.abort();
  }, [token, authHeaders, search, taskType, tab, filtersReady]);

  const handleTaskTypeChange = (val) => {
    setOffset(0);
    setTaskType(val);
    localStorage.setItem(TASK_FILTER_KEY, val);
  };

  const handleSortChange = (value) => {
    setOffset(0);
    setSortOrder(value);
    localStorage.setItem("competitions_sortOrder", value);
  };

  const handleTabChange = (sel) => {
    setOffset(0);
    setTab(sel);
  };

  const handleViewModeChange = (mode) => {
    setViewMode(mode);
    localStorage.setItem("competitions_viewMode", mode);
  };

  const handleLoadMore = () => {
    if (!loading && competitions.length < totalCount) {
      setOffset((p) => p + PAGE_SIZE);
    }
  };

  const clearSearch = () => {
    setSearchInput("");
  };

  const canLoadMore = competitions.length < totalCount;

  return (
    <div className="competitions-shell">
      <Sidebar />

      <div className="competitions-main">
        <Topbar
          title="Active Competitions"
          subtitle="Collect, annotate and model data across languages and modalities. Join a competition, build with your team, and climb the leaderboard."
          showBrowseButton={false}
        />

        <div className="competitions-body">
          <div className="view-switch-row">
            <div className="sort-control">
              <span>Sort by</span>

              <select
                value={sortOrder}
                onChange={(e) => handleSortChange(e.target.value)}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="unknown_dates">Unknown dates only</option>
              </select>
            </div>

            <div className="grid-list-switch">
              <button
                type="button"
                className={viewMode === "grid" ? "active" : ""}
                onClick={() => handleViewModeChange("grid")}
              >
                Grid View
              </button>

              <button
                type="button"
                className={viewMode === "list" ? "active" : ""}
                onClick={() => handleViewModeChange("list")}
              >
                List View
              </button>
            </div>
          </div>

          <div className="competitions-toolbar">
            <div className="task-filters">
              <span className="filter-title">FILTER BY TASK</span>

              {[{ value: ALL_TASKS, label: ALL_TASKS }, ...taskTypeOptions].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={taskType === opt.value ? "active" : ""}
                  onClick={() => handleTaskTypeChange(opt.value)}
                >
                  {opt.label.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="view-tabs">
              {["all", "participating", "organizing"].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={tab === t ? "active" : ""}
                  onClick={() => handleTabChange(t)}
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="competitions-search-row">
            <input
              type="text"
              className="competitions-search-input"
              placeholder="Search competitions..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />

            {searchInput && (
              <button
                type="button"
                className="competitions-search-clear"
                onClick={clearSearch}
              >
                Clear
              </button>
            )}
          </div>

          {loading && offset === 0 ? (
            <div className="competitions-empty-state">Loading competitions...</div>
          ) : (
            <div className={viewMode === "grid" ? "competition-grid" : "competition-list"}>
              {competitions.length === 0 ? (
                <div className="competitions-empty-state">No competitions found.</div>
              ) : (
                competitions.map((item) => {
                  const action = getCardAction(item, navigate);

                  return (
                    <div
                      key={item.id}
                      className={item.muted ? "competition-card muted" : "competition-card"}
                    >
                      <div className="competition-top">
                        <CompetitionTasks types={item.task_types} labelOf={labelOfTaskType} />

                        <div className="competition-chip-row">
                          <RoleChip role={item.user_role} />
                          <StatusChip status={item.status} />
                        </div>
                      </div>

                      <h3>{item.title}</h3>

                      <p>{item.description}</p>

                      <div className="competition-stats">
                        <div>
                          <span>{item.stat1_label}</span>
                          <strong>{item.stat1_value}</strong>
                        </div>

                        <div>
                          <span>{item.stat2_label}</span>
                          <strong>{item.stat2_value}</strong>
                        </div>
                      </div>

                      <div className="competition-footer">
                        <span>{item.footer}</span>

                        <button
                          type="button"
                          className={action.className}
                          onClick={action.onClick}
                        >
                          {action.label}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          <div className="load-more-box">
            <p>
              VIEWING {competitions.length} OF {totalCount} COMPETITIONS
            </p>

            <button
              type="button"
              onClick={handleLoadMore}
              disabled={!canLoadMore || loading}
            >
              {loading && offset > 0
                ? "Loading..."
                : canLoadMore
                  ? "Load More Entries"
                  : "No More Entries"}
            </button>
          </div>
        </div>

        <button
          type="button"
          className="floating-plus"
          onClick={() => navigate("/create-competition")}
        >
          +
        </button>
      </div>
    </div>
  );
}

export default Competitions;