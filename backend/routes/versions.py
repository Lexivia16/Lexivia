"""
routes/versions.py — dataset versions of the team dataset page (replaces the versioning half of
routes/validation.py, which is being removed).

A sample is "validated" when its annotation is finished: evaluate_sample() says S_COMPLETED
(the required number of annotators answered every task, conflicts resolved). No manual flag.

Creating a version:
  1. takes every COMPLETED sample of the caller's scope (team / solo; organizer = everything),
  2. freezes them into a CSV (final decision per task) stored once in R2,
  3. stores the stats in `dataset_versions` (no schema change),
  4. stamps samples.version_tag on the samples this version adds (first version that included them).

R2 key of the CSV is deterministic:  _versions/{competition_id}/{scope_key}/{tag}.csv  (write-once)

Mount in routes/__init__.py (replacing validation_router):
    from .versions import router as versions_router
    router.include_router(versions_router)
"""
import csv
import io
import json
import re
from collections import Counter
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from models import Sample, UserProfile
from models_versioning import DatasetVersion
from services import r2_storage as r2
from services.annotation_service import CONFLICT, CONFLICT_RESOLUTION, NOT_STARTED, S_COMPLETED, S_PARTIAL
from services.participant_scope import resolve_scope
from services.task_registry import TASK_TYPES
from .annotation import _Ctx
from .dataset_hub import _kind, _summary_of, collect_records
from .dataset_overview import _ScopedFinal
from .utils import get_current_user, get_db

router = APIRouter(tags=["versions"])
PAGE = "team-dataset"


# ── helpers ──────────────────────────────────────────────────────────────────

_csv_key = r2.version_csv_key


def _tag_sort_key(tag: str):
    nums = re.findall(r"\d+", tag or "")
    return tuple(int(n) for n in nums) or (0,)


def _next_tag(tags: list[str]) -> str:
    if not tags:
        return "v1.0"
    major, minor = max((_tag_sort_key(t) + (0, 0))[:2] for t in tags)
    return f"v{major}.{minor + 1}"


def _date_label(iso: Optional[str]) -> str:
    try:
        return datetime.fromisoformat(iso).strftime("%b %d, %Y")
    except Exception:
        return iso or ""


def _safe_json(text, default):
    try:
        return json.loads(text or "")
    except Exception:
        return default


def _scope_versions(db: Session, competition_id: str, scope_key: str, include_deleted=False):
    q = db.query(DatasetVersion).filter(
        DatasetVersion.competition_id == competition_id,
        DatasetVersion.scope_key == scope_key,
    )
    if not include_deleted:
        q = q.filter(DatasetVersion.deleted == False)  # noqa: E712
    return q


def _get_version(db, competition_id, scope_key, tag) -> DatasetVersion:
    v = _scope_versions(db, competition_id, scope_key).filter(DatasetVersion.tag == tag).first()
    if not v:
        raise HTTPException(status_code=404, detail=f"Version {tag} not found")
    return v


def _serialize(v: DatasetVersion, names: dict, prev: Optional[DatasetVersion], is_current: bool) -> dict:
    stat_keys = ("total_samples", "validated_samples", "flagged_samples", "rejected_samples", "pending_samples")
    return {
        "id": v.id, "tag": v.tag, "label": v.label or "", "notes": v.notes or "",
        "date": _date_label(v.created_at), "created_at": v.created_at,
        "created_by": names.get(v.created_by) or "Unknown",
        # validated = COMPLETED annotation · flagged = samples still in conflict ·
        # pending = partial + not started · rejected is no longer used (always 0)
        **{k: getattr(v, k) or 0 for k in stat_keys},
        "label_distribution": _safe_json(v.label_distribution_json, {}),
        "changelog": _safe_json(v.changelog_json, []),
        "is_pinned": bool(v.is_pinned), "is_current": is_current,
        "diff": {k: (getattr(v, k) or 0) - (getattr(prev, k) or 0) for k in stat_keys} if prev else {},
    }


def _build_csv(structure: dict, tag: str, records: list) -> bytes:
    """One row per COMPLETED sample: assets + the final decision of every task."""
    assets = sorted(structure["assets"], key=lambda a: a["position"])
    tasks = sorted(structure["tasks"], key=lambda t: t["position"])

    header = ["version", "sample_number", "sample_id", "submitted_at"]
    for a in assets:
        header += [a["key"]] if _kind(a["type"]) == "text" else [f'{a["key"]}_path', f'{a["key"]}_seconds']
    for t in tasks:
        header += [t["key"], f'{t["key"]}_votes', f'{t["key"]}_json']

    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    for r in records:
        by_key = {x["key"]: x for x in r["assets"]}
        row = [tag, r["number"], r["id"], r["submitted_at"]]
        for a in assets:
            x = by_key.get(a["key"]) or {}
            if _kind(a["type"]) == "text":
                row.append(x.get("text") or "")
            else:
                row += [x.get("audio_path") or "", x.get("duration") if x.get("duration") is not None else ""]
        for t in tasks:
            f = r["final"].get(t["key"])
            shape = TASK_TYPES.get(t["type"], {}).get("answer", "text")
            if f:
                row += [_summary_of(shape, f["value"] or {}), f"{f['votes']}/{f['of']}",
                        json.dumps(f["value"], ensure_ascii=False)]
            else:
                row += ["", "", ""]
        w.writerow(row)
    return buf.getvalue().encode("utf-8-sig")        # BOM so Excel reads Arabic / accents correctly


def _label_distribution(structure: dict, records: list) -> dict:
    out = Counter()
    label_tasks = [t["key"] for t in structure["tasks"]
                   if TASK_TYPES.get(t["type"], {}).get("answer") == "labels"]
    for r in records:
        for key in label_tasks:
            f = r["final"].get(key)
            if f:
                out.update((f["value"] or {}).get("labels", []))
    return dict(out.most_common())


# ── list ─────────────────────────────────────────────────────────────────────

@router.get("/competitions/{competition_id}/versions")
def list_versions(competition_id: str, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    scope = resolve_scope(db, competition_id, str(current_user.id), page=None)
    rows = _scope_versions(db, competition_id, scope.write_key).order_by(DatasetVersion.created_at.desc()).all()
    names = {p.user_id: p.full_name for p in db.query(UserProfile).filter(
        UserProfile.user_id.in_({v.created_by for v in rows}))} if rows else {}
    return [_serialize(v, names, rows[i + 1] if i + 1 < len(rows) else None, i == 0) for i, v in enumerate(rows)]


# ── create ───────────────────────────────────────────────────────────────────

@router.post("/competitions/{competition_id}/versions")
def create_version(competition_id: str, body: dict, db: Session = Depends(get_db),
                   current_user=Depends(get_current_user)):
    uid = str(current_user.id)
    scope = resolve_scope(db, competition_id, uid, page=PAGE)
    scope_key = scope.write_key

    ctx = _Ctx(db, competition_id, uid, None, page=PAGE)
    ctx.load_samples(db, competition_id)
    if not ctx.configured:
        raise HTTPException(status_code=400, detail="Annotation is not configured for this competition yet.")

    scoped = _ScopedFinal(ctx)                      # is_final == status is COMPLETED
    done = [s for s in ctx.samples if scoped.is_final(s.id)]
    if not done:
        raise HTTPException(status_code=400, detail="No sample has finished annotation yet.")

    # tag — deleted versions still hold their tag (DB unique constraint + write-once CSV)
    all_tags = [v.tag for v in _scope_versions(db, competition_id, scope_key, include_deleted=True)]
    tag = (body.get("tag") or "").strip() or _next_tag(all_tags)
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,32}", tag):
        raise HTTPException(status_code=422, detail="Tag may only contain letters, digits, '.', '_' and '-'.")
    if tag in all_tags:
        raise HTTPException(status_code=409, detail=f"Version {tag} already exists.")

    # stats
    counts = Counter(ctx.evals[s.id]["status"] for s in ctx.samples)
    total, validated = len(ctx.samples), len(done)
    conflicts = counts[CONFLICT] + counts[CONFLICT_RESOLUTION]
    pending = counts[S_PARTIAL] + counts[NOT_STARTED]

    # frozen CSV
    records = collect_records(db, ctx.structure, done, scoped, details=False)
    label_dist = _label_distribution(ctx.structure, records)
    key = _csv_key(competition_id, scope_key, tag)
    r2.upload(r2.DATASETS_BUCKET, key, _build_csv(ctx.structure, tag, records), "text/csv")

    # changelog vs previous
    prev = _scope_versions(db, competition_id, scope_key).order_by(DatasetVersion.created_at.desc()).first()
    changelog = []
    if prev:
        if validated - (prev.validated_samples or 0):
            changelog.append(f"{validated - (prev.validated_samples or 0):+d} completed samples vs {prev.tag}.")
        if total - (prev.total_samples or 0) > 0:
            changelog.append(f"{total - (prev.total_samples or 0)} new samples collected since {prev.tag}.")
    changelog = changelog or ["First version." if not prev else "No changes vs previous version."]

    try:
        ids = [s.id for s in done]
        for i in range(0, len(ids), 500):          # stamp only samples no earlier version included
            db.query(Sample).filter(Sample.id.in_(ids[i:i + 500]), Sample.version_tag == None) \
              .update({"version_tag": tag}, synchronize_session=False)  # noqa: E711
        row = DatasetVersion(
            competition_id=competition_id, scope_key=scope_key, created_by=uid, tag=tag,
            label=body.get("label", ""), notes=body.get("notes", ""),
            total_samples=total, validated_samples=validated, flagged_samples=conflicts,
            rejected_samples=0, pending_samples=pending,
            label_distribution_json=json.dumps(label_dist, ensure_ascii=False),
            changelog_json=json.dumps(changelog), is_pinned=False, deleted=False,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    except Exception:
        db.rollback()
        r2.remove(r2.DATASETS_BUCKET, [key])        # don't leave an orphan CSV
        raise HTTPException(status_code=500, detail="Could not save the version.")

    return _serialize(row, {uid: getattr(current_user, "full_name", None)}, prev, True)


# ── pin / unpin (declared BEFORE /versions/{tag}: DELETE /versions/pin used to be shadowed) ──

@router.delete("/competitions/{competition_id}/versions/pin")
def unpin_version(competition_id: str, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    scope = resolve_scope(db, competition_id, str(current_user.id), page=PAGE)
    _scope_versions(db, competition_id, scope.write_key, include_deleted=True) \
        .update({"is_pinned": False}, synchronize_session=False)
    db.commit()
    return {"pinned": False}


@router.get("/competitions/{competition_id}/pinned-version")
def get_pinned_version(competition_id: str, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    scope = resolve_scope(db, competition_id, str(current_user.id), page=None)
    v = _scope_versions(db, competition_id, scope.write_key).filter(DatasetVersion.is_pinned == True).first()  # noqa: E712
    if not v:
        return {"pinned": False, "tag": None, "version": None}
    return {"pinned": True, "tag": v.tag, "version": {"tag": v.tag, "label": v.label}}


@router.post("/competitions/{competition_id}/versions/{tag}/pin")
def pin_version(competition_id: str, tag: str, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    scope = resolve_scope(db, competition_id, str(current_user.id), page=PAGE)
    v = _get_version(db, competition_id, scope.write_key, tag)
    _scope_versions(db, competition_id, scope.write_key, include_deleted=True) \
        .update({"is_pinned": False}, synchronize_session=False)
    v.is_pinned = True
    db.commit()
    return {"pinned": True, "tag": tag}


# ── edit / delete / download ─────────────────────────────────────────────────

@router.patch("/competitions/{competition_id}/versions/{tag}")
def update_version(competition_id: str, tag: str, body: dict, db: Session = Depends(get_db),
                   current_user=Depends(get_current_user)):
    scope = resolve_scope(db, competition_id, str(current_user.id), page=PAGE)
    v = _get_version(db, competition_id, scope.write_key, tag)
    if "label" in body:
        v.label = body["label"]
    if "notes" in body:
        v.notes = body["notes"]
    db.commit()
    return {"tag": v.tag, "label": v.label, "notes": v.notes}


@router.delete("/competitions/{competition_id}/versions/{tag}")
def delete_version(competition_id: str, tag: str, db: Session = Depends(get_db),
                   current_user=Depends(get_current_user)):
    scope = resolve_scope(db, competition_id, str(current_user.id), page=PAGE)
    versions = _scope_versions(db, competition_id, scope.write_key).order_by(DatasetVersion.created_at.desc()).all()
    if versions and versions[0].tag == tag:
        raise HTTPException(status_code=409, detail="Cannot delete the latest version.")
    v = next((x for x in versions if x.tag == tag), None)
    if not v:
        raise HTTPException(status_code=404, detail=f"Version {tag} not found")
    v.deleted = True            # soft delete; the CSV stays in R2 for the audit trail
    v.is_pinned = False
    db.commit()
    return {"deleted": True, "tag": tag}


@router.get("/competitions/{competition_id}/versions/{tag}/download")
def download_version(competition_id: str, tag: str, db: Session = Depends(get_db),
                     current_user=Depends(get_current_user)):
    """Returns a 5-minute signed R2 link to this version's CSV (scope-checked: own team only)."""
    scope = resolve_scope(db, competition_id, str(current_user.id), page=None)
    _get_version(db, competition_id, scope.write_key, tag)
    key = _csv_key(competition_id, scope.write_key, tag)
    url = r2.signed_url(r2.DATASETS_BUCKET, key, 300, download_name=f"{competition_id}-{tag}.csv")
    if not url or not r2.exists(r2.DATASETS_BUCKET, key):
        raise HTTPException(status_code=404, detail="CSV for this version was not found.")
    return {"url": url, "filename": f"{competition_id}-{tag}.csv"}