"""Route table sanity + every read endpoint serializes (catches response-model drift)."""
import pytest

from conftest import uniq

LIST_ENDPOINTS = [
    "/api/auth/users", "/api/auth/me", "/api/workflows", "/api/secrets", "/api/tables", "/api/metrics",
    "/api/volumes", "/api/dashboards", "/api/alerts", "/api/genie/config", "/api/genie/history",
    "/api/notebooks", "/api/ingestion/sources", "/api/lakebase/tables", "/api/sharing/shares",
    "/api/cluster-policies", "/api/pipelines", "/api/ai-gateway/routes", "/api/ai-gateway/logs",
    "/api/git-repos", "/api/auth/tokens", "/api/auth/scopes", "/api/feature-tables",
    "/api/models/deployments", "/api/billing/config", "/api/billing/usage-report", "/api/sql/history",
    "/api/audit-logs", "/api/operations", "/api/auth/sso/config", "/api/license",
]


def test_no_duplicate_routes():
    from app.main import app
    seen = {}
    for r in app.routes:
        for m in getattr(r, "methods", None) or []:
            key = (m, r.path)
            assert key not in seen, f"duplicate route {key}"
            seen[key] = r


@pytest.mark.parametrize("path", LIST_ENDPOINTS)
def test_list_endpoint_serializes(client, admin_headers, sales_table, path):
    r = client.get(path, headers=admin_headers)
    assert r.status_code == 200, f"{path}: {r.status_code} {r.text[:300]}"


def test_lakebase_crud(client, editor_headers, admin_headers):
    t = client.post("/api/lakebase/tables", json={"name": uniq("orders"), "columns": [
        {"name": "qty", "type": "integer"}, {"name": "item", "type": "text"}]}, headers=admin_headers)
    assert t.status_code == 200, t.text
    tid = t.json()["id"]
    assert client.post(f"/api/lakebase/tables/{tid}/rows", json={"values": {"qty": 2, "item": "bolt"}}, headers=admin_headers).status_code == 200
    assert "bolt" in client.get(f"/api/lakebase/tables/{tid}/rows", headers=admin_headers).text
    assert client.delete(f"/api/lakebase/tables/{tid}", headers=admin_headers).status_code == 200


def test_lakebase_rejects_reserved_and_injection(client, admin_headers):
    r = client.post("/api/lakebase/tables", json={"name": uniq("t"), "columns": [{"name": "id", "type": "integer"}]}, headers=admin_headers)
    assert r.status_code == 400
    r = client.post("/api/lakebase/tables", json={"name": 'x"; DROP SCHEMA lakebase; --', "columns": [{"name": "a", "type": "text"}]}, headers=admin_headers)
    assert r.status_code == 400
    r = client.post("/api/lakebase/tables", json={"name": uniq("t"), "columns": [{"name": "a", "type": "text; DROP"}]}, headers=admin_headers)
    assert r.status_code == 400


def test_delta_sharing_requires_recipient_token(client):
    assert client.get("/delta-sharing/shares").status_code == 401
    assert client.get("/delta-sharing/shares", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_operations_cancel_unknown(client, editor_headers):
    r = client.post("/api/operations/does-not-exist/cancel", headers=editor_headers)
    assert r.status_code in (200, 404)
