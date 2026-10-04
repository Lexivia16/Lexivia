import Modal from "../Modal";
import { fmtDate, fmtScore } from "./format";

export default function SubmissionsModal({ submissions, loading, onClose }) {
    const tone = (s) => (s === "done" ? ["#e6f9ef", "#1a7a44"] : s === "failed" ? ["#fdeaea", "#c0392b"] : ["#fff7ed", "#b85200"]);
    return (
        <Modal wide title="Submissions" subtitle={`${submissions.length} shown`} onClose={onClose}>
            {loading ? (
                <p className="detail-empty">Loading submissions…</p>
            ) : submissions.length === 0 ? (
                <p className="detail-empty">No submissions yet.</p>
            ) : (
                <table className="submission-table">
                    <thead><tr><th>Team</th><th>Score</th><th>Time</th><th>Status</th></tr></thead>
                    <tbody>
                        {submissions.map((s) => {
                            const [bg, color] = tone(s.status);
                            return (
                                <tr key={s.id}>
                                    <td style={{ fontWeight: 600 }}>
                                        {s.team_name}{!s.is_team && <span className="sub"> (solo)</span>}
                                    </td>
                                    <td>{fmtScore(s.score)}</td>
                                    <td>{fmtDate(s.submitted_at)}</td>
                                    <td><span className="pill" style={{ background: bg, color }} title={s.error_message || ""}>{s.status || "pending"}</span></td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
        </Modal>
    );
}