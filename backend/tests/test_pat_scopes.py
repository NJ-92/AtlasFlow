from conftest import uniq


def _pat(client, headers, scopes):
    r = client.post("/api/auth/tokens", json={"name": uniq("pat"), "scopes": scopes, "expires_in_days": 1}, headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    raw = body.get("token") or body.get("raw_token")
    assert raw and raw.startswith("atlasflow_pat_")
    return body["id"], {"Authorization": "Bearer " + raw}


def test_unknown_scope_rejected(client, admin_headers, licensed):
    r = client.post("/api/auth/tokens", json={"name": "x", "scopes": ["root:everything"]}, headers=admin_headers)
    assert r.status_code == 400


def test_scope_narrows_admin(client, admin_headers, licensed):
    _, h = _pat(client, admin_headers, ["tables:read"])
    assert client.get("/api/tables", headers=h).status_code == 200
    assert client.post("/api/secrets", json={"name": uniq("s"), "value": "v"}, headers=h).status_code == 403


def test_pat_never_exceeds_role(client, viewer_headers):
    _, h = _pat(client, viewer_headers, ["all"])
    assert client.post("/api/secrets", json={"name": uniq("s"), "value": "v"}, headers=h).status_code == 403


def test_revoked_pat_rejected(client, admin_headers):
    tid, h = _pat(client, admin_headers, ["all"])
    assert client.get("/api/tables", headers=h).status_code == 200
    assert client.delete(f"/api/auth/tokens/{tid}", headers=admin_headers).status_code == 200
    assert client.get("/api/tables", headers=h).status_code == 401


def test_pat_hash_only_in_list(client, admin_headers):
    _, h = _pat(client, admin_headers, ["all"])
    raw = h["Authorization"].split(" ", 1)[1]
    assert raw not in client.get("/api/auth/tokens", headers=admin_headers).text
