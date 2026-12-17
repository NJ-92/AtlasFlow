"""
Test harness for the AtlasFlow API.

Runs against a real PostgreSQL (Lakebase needs it, and it keeps tests honest about the
production database). Point TEST_DATABASE_URL at a server where the user may create
databases; a fresh `atlasflow_test` database is (re)created for every session.

Spark is NOT needed: tests that exercise Spark-backed endpoints replace spark-submit
with a fake that records the job and its SQL (see the `fake_spark` fixture). The real
Spark path is covered by scripts/e2e_smoke.py against a running stack.
"""
import os
import sys
import tempfile
import uuid

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

BASE_URL = os.getenv("TEST_DATABASE_URL", "postgresql://orchestrator:orchestrator@localhost:5432/atlasflow_test")
_url = make_url(BASE_URL)
_admin_engine = create_engine(_url.set(database="postgres"), isolation_level="AUTOCOMMIT")
with _admin_engine.connect() as c:
    c.execute(text(f'DROP DATABASE IF EXISTS "{_url.database}" WITH (FORCE)'))
    c.execute(text(f'CREATE DATABASE "{_url.database}"'))
_admin_engine.dispose()

_tmp = tempfile.mkdtemp(prefix="atlasflow-tests-")
os.chmod(_tmp, 0o755)
os.environ.update({
    "DATABASE_URL": BASE_URL,
    "ATLASFLOW_DATA_DIR": os.path.join(_tmp, "data"),
    "ATLASFLOW_VOLUMES_ROOT": os.path.join(_tmp, "data", "volumes"),
    "ATLASFLOW_JOBS_DIR": os.path.join(_tmp, "jobs"),
    "NOTEBOOK_OUTPUT_DIR": os.path.join(_tmp, "data", "notebook_runs"),
    "ATLASFLOW_ENCRYPTION_KEY": Fernet.generate_key().decode(),
    "ATLASFLOW_JWT_SECRET": "test-secret-" + uuid.uuid4().hex,
    "ATLASFLOW_ADMIN_BOOTSTRAP_PASSWORD": "admin-test-pass",
    "ATLASFLOW_AUTOSCALE_ENABLED": "false",
})
for d in ("data", "jobs"):
    os.makedirs(os.path.join(_tmp, d), exist_ok=True)

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from app import main, task_runners  # noqa: E402
from app.ee import licensing  # noqa: E402
from app.ee.tools.issue_license import sign  # noqa: E402
from cryptography.hazmat.primitives import serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey  # noqa: E402
import base64  # noqa: E402

# Tests sign licenses with a throwaway key, never the vendor's.
TEST_SIGNING_KEY = Ed25519PrivateKey.generate()
licensing.PUBLIC_KEY_B64 = base64.b64encode(TEST_SIGNING_KEY.public_key().public_bytes(
    serialization.Encoding.Raw, serialization.PublicFormat.Raw)).decode()


def make_license(**overrides):
    payload = {"customer": "Test Co", "tier": "business", "features": ["*"], "seats": 0,
               "expires": "2099-01-01", "issued": "2026-01-01", "license_id": "lic_test"}
    payload.update(overrides)
    return sign(TEST_SIGNING_KEY, payload)

ADMIN_PASSWORD = "admin-test-pass"


@pytest.fixture(scope="session")
def client():
    main.limiter.enabled = False
    with TestClient(main.app) as c:
        yield c


def _login(client, username, password):
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture(scope="session")
def admin_headers(client):
    return {"Authorization": "Bearer " + _login(client, "admin", ADMIN_PASSWORD)}


@pytest.fixture(scope="session")
def make_user(client, admin_headers):
    def _make(role):
        name = f"{role}_{uuid.uuid4().hex[:8]}"
        r = client.post("/api/auth/users", json={"username": name, "password": "Pw-" + name, "role": role}, headers=admin_headers)
        assert r.status_code == 200, r.text
        return {"Authorization": "Bearer " + _login(client, name, "Pw-" + name)}, name
    return _make


@pytest.fixture(scope="session")
def editor_headers(make_user):
    return make_user("editor")[0]


@pytest.fixture(scope="session")
def viewer_headers(make_user):
    return make_user("viewer")[0]


def uniq(prefix):
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


class FakeSpark:
    """Stands in for spark-submit. Records every job; returns canned output."""

    def __init__(self):
        self.calls = []
        self.sql = []
        self.next_output = None
        self.fail = False

    def __call__(self, command, params):
        args = params.get("args", [])
        self.calls.append((command, args))
        if "--sql-file" in args:
            with open(args[args.index("--sql-file") + 1]) as f:
                self.sql.append(f.read())
        if self.fail:
            return False, "simulated Spark failure", {}
        if self.next_output is not None:
            return True, "ok", self.next_output
        if command.endswith("onboard_table.py"):
            out = args[args.index("--output") + 1]
            os.makedirs(out, exist_ok=True)
            return True, "ok", {"row_count": 3, "columns": [
                {"name": "id", "type": "int"}, {"name": "region", "type": "string"},
                {"name": "amount", "type": "double"}, {"name": "ssn", "type": "string"}]}
        return True, "ok", {"columns": ["x"], "rows": [{"x": 1}], "row_count": 1}


@pytest.fixture
def fake_spark(monkeypatch):
    fs = FakeSpark()
    monkeypatch.setattr(task_runners, "run_spark_submit", fs)
    return fs


@pytest.fixture
def sales_table(client, admin_headers, fake_spark):
    name = uniq("sales")
    r = client.post("/api/tables/upload", headers=admin_headers, data={"name": name, "file_format": "csv"},
                    files={"file": ("s.csv", b"id,region,amount,ssn\n1,a,1,x\n")})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture
def licensed(client, admin_headers):
    r = client.post("/api/license", json={"key": make_license()}, headers=admin_headers)
    assert r.status_code == 200, r.text
    yield r.json()
    client.delete("/api/license", headers=admin_headers)
