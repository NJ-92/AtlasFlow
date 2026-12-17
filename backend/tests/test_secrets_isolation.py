import os

from conftest import uniq


def test_secret_encrypted_at_rest_and_hidden(client, editor_headers):
    from app.database import SessionLocal
    from app import models
    name = uniq("sec")
    assert client.post("/api/secrets", json={"name": name, "value": "hunter2-plaintext"}, headers=editor_headers).status_code == 200
    assert "hunter2-plaintext" not in client.get("/api/secrets", headers=editor_headers).text
    db = SessionLocal()
    try:
        row = db.query(models.Secret).filter_by(name=name).first()
        stored = " ".join(str(getattr(row, c.name)) for c in models.Secret.__table__.columns)
        assert "hunter2-plaintext" not in stored
    finally:
        db.close()


def test_user_code_cannot_read_platform_secrets():
    from app.task_runners import run_python, run_shell
    ok, logs, out = run_python(
        "import os\ntask_output = {'jwt': os.getenv('ATLASFLOW_JWT_SECRET'), 'db': os.getenv('DATABASE_URL'),"
        " 'key': os.getenv('ATLASFLOW_ENCRYPTION_KEY')}", {"_timeout": 60})
    assert ok, logs
    assert out == {"jwt": None, "db": None, "key": None}
    ok, logs, _ = run_shell("env", {"_timeout": 30})
    assert ok
    leaked = [l for l in logs.splitlines() if os.environ["ATLASFLOW_JWT_SECRET"] in l or l.startswith("DATABASE_URL=")]
    assert not leaked, leaked


def test_user_code_runs_unprivileged_when_root():
    from app.task_runners import run_python
    ok, logs, out = run_python("import os\ntask_output = {'uid': os.getuid()}", {"_timeout": 60})
    assert ok, logs
    if os.geteuid() == 0:
        assert out["uid"] != 0
        ok, logs, out = run_python("task_output = {'env': open('/proc/1/environ','rb').read()[:10].decode('latin1')}", {"_timeout": 60})
        assert not ok or "ATLASFLOW" not in str(out)


def test_python_task_params_and_output():
    from app.task_runners import run_python
    ok, logs, out = run_python("print('hi', upstream['a']['n'])\ntask_output = {'double': upstream['a']['n'] * 2}",
                               {"upstream": {"a": {"n": 21}}, "_timeout": 60})
    assert ok and "hi 21" in logs and out == {"double": 42}


def test_python_task_error_reported():
    from app.task_runners import run_python
    ok, logs, _ = run_python("raise ValueError('boom')", {"_timeout": 60})
    assert not ok and "boom" in logs


def test_python_task_timeout():
    from app.task_runners import run_python
    ok, logs, _ = run_python("import time\ntime.sleep(30)", {"_timeout": 2})
    assert not ok and "Timed out" in logs
