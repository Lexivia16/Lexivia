"""
One-off: copy every file the database points to from Supabase Storage to Cloudflare R2
(same bucket name, same key -> no database change needed).

Run from the backend folder, with your venv active:
    python scripts/migrate_storage_to_r2.py --dry     # only counts what would be copied
    python scripts/migrate_storage_to_r2.py           # copies; safe to re-run (skips what is already in R2)

Failed files are written to migrate_failures.txt. Nothing is ever deleted from Supabase.
"""
import mimetypes
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import text  # noqa: E402
from database import SessionLocal  # noqa: E402
from supabase_client import supabase  # noqa: E402
from services import r2_storage as r2  # noqa: E402

# (supabase bucket, r2 bucket, query returning the storage paths)
SOURCES = [
    ("audio-samples", r2.AUDIO_BUCKET,
     "SELECT DISTINCT storage_path FROM sample_assets WHERE storage_path IS NOT NULL"),
    ("audio-samples", r2.AUDIO_BUCKET,
     "SELECT DISTINCT audio_url FROM data_samples WHERE audio_url IS NOT NULL AND audio_url <> ''"),
    ("competition-datasets", r2.DATASETS_BUCKET,
     "SELECT DISTINCT storage_path FROM competition_datasets WHERE storage_path IS NOT NULL"),
    ("experiment-models", r2.MODELS_BUCKET,
     "SELECT DISTINCT artifact_path FROM experiment_runs WHERE artifact_path IS NOT NULL"),
    # submissions.storage_path: check which bucket routes/submissions.py uploads to, then add it here.
]


def main(dry: bool):
    db = SessionLocal()
    copied = skipped = 0
    failures = []
    try:
        for sb_bucket, r2_bucket, sql in SOURCES:
            paths = [r[0] for r in db.execute(text(sql)).fetchall() if r[0]]
            print(f"{sb_bucket}: {len(paths)} files referenced")
            for i, path in enumerate(paths, 1):
                if r2.exists(r2_bucket, path):
                    skipped += 1
                    continue
                if dry:
                    copied += 1
                    continue
                try:
                    data = supabase.storage.from_(sb_bucket).download(path)
                    ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
                    r2.upload(r2_bucket, path, bytes(data), ctype)
                    if not r2.exists(r2_bucket, path):
                        raise RuntimeError("not found in R2 after upload")
                    copied += 1
                except Exception as exc:
                    failures.append(f"{sb_bucket}/{path}  {exc}")
                if i % 50 == 0:
                    print(f"  {i}/{len(paths)}")
    finally:
        db.close()

    print(f"\n{'would copy' if dry else 'copied'}: {copied} · already in R2: {skipped} · failed: {len(failures)}")
    if failures:
        Path("migrate_failures.txt").write_text("\n".join(failures), encoding="utf-8")
        print("failures listed in migrate_failures.txt")


if __name__ == "__main__":
    main("--dry" in sys.argv)