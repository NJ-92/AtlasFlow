from datetime import date

from conftest import make_license, uniq


def test_community_by_default(client, admin_headers):
    st = client.get("/api/license", headers=admin_headers).json()
    assert st["edition"] == "community" and st["features"] == []


def test_business_features_402_without_license(client, admin_headers):
    r = client.post("/api/auth/tokens", json={"name": uniq("p"), "scopes": ["tables:read"]}, headers=admin_headers)
    assert r.status_code == 402
    r = client.post("/api/ai-gateway/routes", json={"name": uniq("r"), "provider": "anthropic", "model": "m",
                                                     "api_key_secret_name": "x"}, headers=admin_headers)
    assert r.status_code == 402
    assert client.get("/api/auth/sso/config").json() == {"oidc_enabled": False, "saml_enabled": False}


def test_full_access_pat_is_community(client, admin_headers):
    r = client.post("/api/auth/tokens", json={"name": uniq("p"), "scopes": ["all"]}, headers=admin_headers)
    assert r.status_code == 200


def test_install_and_use_license(client, admin_headers, licensed):
    assert licensed["edition"] == "business" and "pat_scopes" in licensed["features"]
    r = client.post("/api/auth/tokens", json={"name": uniq("p"), "scopes": ["tables:read"]}, headers=admin_headers)
    assert r.status_code == 200


def test_only_admin_installs(client, editor_headers):
    assert client.post("/api/license", json={"key": make_license()}, headers=editor_headers).status_code == 403


def test_tampered_or_foreign_key_rejected(client, admin_headers):
    good = make_license()
    body, sig = good.split(".")
    tampered = body[:-2] + ("A" if body[-2] != "A" else "B") + body[-1] + "." + sig
    assert client.post("/api/license", json={"key": tampered}, headers=admin_headers).status_code == 400
    assert client.post("/api/license", json={"key": "garbage"}, headers=admin_headers).status_code == 400


def test_feature_subset(client, admin_headers):
    r = client.post("/api/license", json={"key": make_license(features=["sso"])}, headers=admin_headers)
    assert r.json()["features"] == ["sso"]
    assert client.post("/api/auth/tokens", json={"name": uniq("p"), "scopes": ["tables:read"]}, headers=admin_headers).status_code == 402
    client.delete("/api/license", headers=admin_headers)


def test_expiry_grace_and_seats():
    from app.ee.licensing import evaluate
    p = {"customer": "C", "tier": "business", "features": ["*"], "expires": "2026-06-01", "seats": 2}
    assert evaluate(p, today=date(2026, 5, 1))["status"] == "active"
    g = evaluate(p, today=date(2026, 6, 5))
    assert g["status"] == "grace" and g["features"]
    e = evaluate(p, today=date(2026, 7, 1))
    assert e["status"] == "expired" and e["features"] == [] and e["edition"] == "community"
    s = evaluate(p, today=date(2026, 5, 1), active_users=3)
    assert s["features"] and any("seats" in w for w in s["warnings"])
