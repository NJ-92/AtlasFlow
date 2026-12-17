import io
import os

import pytest

from conftest import uniq


def test_storage_blocks_traversal(tmp_path, monkeypatch):
    from app import storage
    monkeypatch.setattr(storage, "VOLUMES_ROOT", tmp_path)
    storage.upload("v", "", "a.txt", io.BytesIO(b"hi"))
    assert [e["name"] for e in storage.list_dir("v")] == ["a.txt"]
    for bad in ("../x", "../../etc", "a/../../.."):
        with pytest.raises(storage.StoragePathError):
            storage.resolve("v", bad)
    with pytest.raises(storage.StoragePathError):
        storage.upload("v", "", "..", io.BytesIO(b"x"))
    # a filename with path components is reduced to its basename
    storage.upload("v", "", "../../evil.txt", io.BytesIO(b"x"))
    assert (tmp_path / "v" / "evil.txt").exists() and not (tmp_path.parent / "evil.txt").exists()


def test_storage_blocks_symlink_escape(tmp_path, monkeypatch):
    from app import storage
    monkeypatch.setattr(storage, "VOLUMES_ROOT", tmp_path / "root")
    storage.mkdir("v", "")
    os.symlink("/etc", tmp_path / "root" / "v" / "link")
    with pytest.raises(storage.StoragePathError):
        storage.list_dir("v", "link")


def test_volume_api_roundtrip(client, editor_headers, admin_headers):
    v = client.post("/api/volumes", json={"name": uniq("vol")}, headers=editor_headers).json()
    vid = v["id"]
    assert client.post(f"/api/volumes/{vid}/mkdir?path=&name=raw", headers=editor_headers).status_code == 200
    r = client.post(f"/api/volumes/{vid}/upload", data={"path": "raw"}, files={"file": ("f.csv", b"a,b\n1,2\n")}, headers=editor_headers)
    assert r.status_code == 200
    assert [e["name"] for e in client.get(f"/api/volumes/{vid}/browse?path=raw", headers=editor_headers).json()] == ["f.csv"]
    d = client.get(f"/api/volumes/{vid}/download?path=raw/f.csv", headers=editor_headers)
    assert d.status_code == 200 and d.content == b"a,b\n1,2\n"
    assert client.get(f"/api/volumes/{vid}/browse?path=../..", headers=editor_headers).status_code == 400
    assert client.get(f"/api/volumes/{vid}/download?path=raw/missing", headers=editor_headers).status_code == 404
    assert client.delete(f"/api/volumes/{vid}", headers=admin_headers).status_code == 200


def test_restricted_volume(client, admin_headers, make_user):
    v = client.post("/api/volumes", json={"name": uniq("vol"), "visibility": "restricted"}, headers=admin_headers).json()
    h, _ = make_user("editor")
    assert client.get(f"/api/volumes/{v['id']}/browse", headers=h).status_code == 403
