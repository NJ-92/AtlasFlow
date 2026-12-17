"""
File operations backing Volumes (browsable arbitrary-file storage, as opposed to the
tabular Table catalog).

Storage is a plain directory tree on the shared `lake-data` volume (the same place Delta
tables already live), rooted at ATLASFLOW_VOLUMES_ROOT (default `/data/volumes`). Each
Volume is one subdirectory. This replaced the earlier MinIO/S3 backend: MinIO is AGPLv3
and its upstream repo is archived, which blocks sales to buyers with a no-AGPL procurement
policy (see NOTICE / LICENSES.md).

Honest limits:
- This is single-node storage. Multi-node object storage (S3, or a permissively
  licensed S3-compatible server) would be a separate backend behind these same functions.
- Every path is resolved and checked to stay inside its volume's directory, so `..`,
  absolute paths and symlinks pointing outside the volume are rejected.
"""
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path

VOLUMES_ROOT = Path(os.getenv("ATLASFLOW_VOLUMES_ROOT", "/data/volumes"))


class StoragePathError(ValueError):
    """Raised when a requested path would escape its volume's directory."""


def ensure_root():
    """Called on backend startup - creates the volumes root if it doesn't exist yet."""
    try:
        VOLUMES_ROOT.mkdir(parents=True, exist_ok=True)
    except OSError:
        pass  # surfaced later by /api/diagnostics' writability check


# Kept so older call sites keep working.
ensure_bucket = ensure_root


def _volume_dir(volume_name: str) -> Path:
    if not volume_name or "/" in volume_name or volume_name in (".", ".."):
        raise StoragePathError("Invalid volume name")
    return VOLUMES_ROOT / volume_name


def resolve(volume_name: str, path: str = "") -> Path:
    """Maps a volume-relative path to a real filesystem path, refusing anything that
    would land outside the volume (path traversal / symlink escape)."""
    base = _volume_dir(volume_name)
    base.mkdir(parents=True, exist_ok=True)
    base_real = base.resolve()
    target = (base / (path or "").strip("/")).resolve()
    if target != base_real and base_real not in target.parents:
        raise StoragePathError("Path escapes the volume")
    return target


def _safe_filename(filename: str) -> str:
    name = os.path.basename((filename or "").replace("\\", "/"))
    if name in ("", ".", ".."):
        raise StoragePathError("Invalid file name")
    return name


def list_dir(volume_name: str, path: str = "") -> list:
    """Returns immediate children (files and subdirectories) at `path` within a volume."""
    d = resolve(volume_name, path)
    if not d.exists():
        return []
    if not d.is_dir():
        raise StoragePathError("Not a directory")
    entries = []
    for child in d.iterdir():
        st = child.stat()
        is_dir = child.is_dir()
        entries.append({
            "name": child.name,
            "is_dir": is_dir,
            "size": None if is_dir else st.st_size,
            "last_modified": None if is_dir else datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
        })
    entries.sort(key=lambda e: (not e["is_dir"], e["name"].lower()))
    return entries


def mkdir(volume_name: str, path: str):
    resolve(volume_name, path).mkdir(parents=True, exist_ok=True)


def upload(volume_name: str, path: str, filename: str, fileobj):
    d = resolve(volume_name, path)
    d.mkdir(parents=True, exist_ok=True)
    dest = resolve(volume_name, f"{(path or '').strip('/')}/{_safe_filename(filename)}")
    tmp = dest.with_name(dest.name + ".uploading")
    with open(tmp, "wb") as out:
        shutil.copyfileobj(fileobj, out, length=1024 * 1024)
    os.replace(tmp, dest)  # atomic: readers never see a half-written file


def delete(volume_name: str, path: str, is_dir: bool):
    target = resolve(volume_name, path)
    if target == resolve(volume_name, ""):
        raise StoragePathError("Refusing to delete the volume root; delete the volume instead")
    if not target.exists():
        return
    if is_dir:
        shutil.rmtree(target)
    else:
        target.unlink()


def file_path(volume_name: str, path: str) -> Path:
    """Real path of a file for streaming it back to the client (see /download)."""
    p = resolve(volume_name, path)
    if not p.is_file():
        raise FileNotFoundError(path)
    return p


def delete_volume_prefix(volume_name: str):
    """Called when a whole Volume is deleted - removes its directory."""
    d = _volume_dir(volume_name)
    if d.exists():
        shutil.rmtree(d)
