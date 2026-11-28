"""
services/r2_storage.py — Cloudflare R2 (S3-compatible) replacement for supabase.storage.

ONE physical bucket (R2_BUCKET, e.g. "lexivia"). What used to be separate Supabase buckets are now
folder prefixes inside it:

    audio-samples/{competition}/{sample}/{asset}.wav      (AUDIO_BUCKET)
    competition-datasets/{competition}/...                (DATASETS_BUCKET, also holds _versions/ CSVs)
    experiment-models/...                                 (MODELS_BUCKET)

Callers still pass (AUDIO_BUCKET, key) exactly as before; the prefix is added here. The paths stored
in Postgres (sample_assets.storage_path ...) never contain the prefix, so no DB change is needed.

.env:
    R2_ACCOUNT_ID=...
    R2_ACCESS_KEY_ID=...
    R2_SECRET_ACCESS_KEY=...
    R2_BUCKET=lexivia
"""
import os
from pathlib import Path
from typing import Iterable, Optional

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

BUCKET = os.getenv("R2_BUCKET", "lexivia")

# logical "buckets" = prefixes inside the single R2 bucket
AUDIO_BUCKET = "audio-samples"
DATASETS_BUCKET = "competition-datasets"
MODELS_BUCKET = "experiment-models"

_account = os.getenv("R2_ACCOUNT_ID")
if not (_account and os.getenv("R2_ACCESS_KEY_ID") and os.getenv("R2_SECRET_ACCESS_KEY")):
    raise ValueError("Missing R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY")

_s3 = boto3.client(
    "s3",
    endpoint_url=f"https://{_account}.r2.cloudflarestorage.com",
    aws_access_key_id=os.getenv("R2_ACCESS_KEY_ID"),
    aws_secret_access_key=os.getenv("R2_SECRET_ACCESS_KEY"),
    region_name="auto",
    config=Config(signature_version="s3v4", retries={"max_attempts": 3}),
)


def _k(prefix: str, key: str) -> str:
    return f"{prefix}/{key.lstrip('/')}"


def upload(prefix: str, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
    _s3.put_object(Bucket=BUCKET, Key=_k(prefix, key), Body=data, ContentType=content_type)


def upload_file(prefix: str, key: str, path, content_type: str = "application/octet-stream") -> None:
    """Streams a file from disk (multipart for big ones): use for model artifacts."""
    _s3.upload_file(str(path), BUCKET, _k(prefix, key), ExtraArgs={"ContentType": content_type})


def version_csv_key(competition_id: str, scope_key: str, tag: str) -> str:
    """Key (inside DATASETS_BUCKET) of the frozen CSV of a dataset version (write-once)."""
    return f"_versions/{competition_id}/{scope_key}/{tag}.csv"


def download(prefix: str, key: str) -> bytes:
    return _s3.get_object(Bucket=BUCKET, Key=_k(prefix, key))["Body"].read()


def exists(prefix: str, key: str) -> bool:
    try:
        _s3.head_object(Bucket=BUCKET, Key=_k(prefix, key))
        return True
    except ClientError:
        return False


def remove(prefix: str, keys: Iterable[str]) -> None:
    keys = [_k(prefix, k) for k in keys if k]
    for i in range(0, len(keys), 1000):
        _s3.delete_objects(
            Bucket=BUCKET,
            Delete={"Objects": [{"Key": k} for k in keys[i:i + 1000]], "Quiet": True},
        )


def signed_url(prefix: str, key: str, expires: int = 3600, download_name: Optional[str] = None) -> Optional[str]:
    """Time-limited GET link. download_name forces a 'Save as' with that file name."""
    params = {"Bucket": BUCKET, "Key": _k(prefix, key)}
    if download_name:
        params["ResponseContentDisposition"] = f'attachment; filename="{download_name}"'
    try:
        return _s3.generate_presigned_url("get_object", Params=params, ExpiresIn=expires)
    except Exception:
        return None