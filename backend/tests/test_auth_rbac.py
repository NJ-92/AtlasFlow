from conftest import uniq


def test_health(client):
    assert client.get("/api/health").status_code == 200


def test_login_wrong_password(client):
    r = client.post("/api/auth/login", json={"username": "admin", "password": "nope"})
    assert r.status_code == 401


def test_unauthenticated_rejected(client):
    assert client.get("/api/tables").status_code in (401, 403)


def test_garbage_token_rejected(client):
    assert client.get("/api/tables", headers={"Authorization": "Bearer not-a-jwt"}).status_code == 401


def test_me(client, editor_headers):
    r = client.get("/api/auth/me", headers=editor_headers)
    assert r.status_code == 200 and r.json()["role"] == "editor"


def test_only_admin_creates_users(client, editor_headers):
    r = client.post("/api/auth/users", json={"username": uniq("x"), "password": "p", "role": "admin"}, headers=editor_headers)
    assert r.status_code == 403


def test_viewer_cannot_write(client, viewer_headers):
    assert client.post("/api/secrets", json={"name": uniq("s"), "value": "v"}, headers=viewer_headers).status_code == 403
    assert client.post("/api/volumes", json={"name": uniq("v")}, headers=viewer_headers).status_code == 403
    assert client.post("/api/sql/query", json={"sql": "SELECT 1"}, headers=viewer_headers).status_code == 403


def test_editor_cannot_admin(client, editor_headers):
    assert client.get("/api/audit-logs", headers=editor_headers).status_code == 403


def test_login_rate_limited(client):
    from app import main
    main.limiter.enabled = True
    try:
        codes = [client.post("/api/auth/login", json={"username": "ghost", "password": "x"}).status_code for _ in range(7)]
    finally:
        main.limiter.enabled = False
    assert 429 in codes
