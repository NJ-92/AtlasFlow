import time

from conftest import uniq


def _wait(client, headers, run_id, timeout=60):
    end = time.time() + timeout
    while time.time() < end:
        r = client.get(f"/api/runs/{run_id}", headers=headers).json()
        if r["status"] not in ("pending", "running"):
            return r
        time.sleep(0.5)
    raise AssertionError("run did not finish")


def _create(client, headers, tasks, **kw):
    r = client.post("/api/workflows", json={"name": uniq("wf"), "tasks": tasks, **kw}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_dag_passes_task_values(client, editor_headers):
    wf = _create(client, editor_headers, [
        {"key": "a", "type": "shell", "command": "echo 'ATLASFLOW_OUTPUT_JSON:{\"n\": 5}'"},
        {"key": "b", "type": "python", "command": "task_output = {'m': upstream['a']['n'] + 1}", "depends_on": ["a"]},
    ])
    run = client.post(f"/api/workflows/{wf['id']}/trigger", headers=editor_headers).json()
    r = _wait(client, editor_headers, run["run_id"])
    assert r["status"] == "success", r
    b = next(t for t in r["task_runs"] if t.get("task_key") == "b")
    assert b.get("output") == {"m": 6}


def test_failure_marks_downstream(client, editor_headers):
    wf = _create(client, editor_headers, [
        {"key": "a", "type": "shell", "command": "exit 3"},
        {"key": "b", "type": "shell", "command": "echo never", "depends_on": ["a"]},
    ])
    run = client.post(f"/api/workflows/{wf['id']}/trigger", headers=editor_headers).json()
    r = _wait(client, editor_headers, run["run_id"])
    assert r["status"] == "failed"
    assert {t["task_key"]: t["status"] for t in r["task_runs"]}["b"] == "upstream_failed"


def test_cycle_rejected(client, editor_headers):
    r = client.post("/api/workflows", json={"name": uniq("wf"), "tasks": [
        {"key": "a", "type": "shell", "command": "true", "depends_on": ["b"]},
        {"key": "b", "type": "shell", "command": "true", "depends_on": ["a"]}]}, headers=editor_headers)
    assert r.status_code == 400


def test_policy_restricts_task_types(client, admin_headers, editor_headers):
    pname = uniq("pol")
    assert client.post("/api/cluster-policies", json={"name": pname, "allowed_task_types": ["sql"]}, headers=admin_headers).status_code == 200
    r = client.post("/api/workflows", json={"name": uniq("wf"), "cluster_policy_name": pname,
                                            "tasks": [{"key": "a", "type": "shell", "command": "true"}]}, headers=editor_headers)
    assert r.status_code == 400


def test_delete_workflow_with_runs(client, admin_headers, editor_headers):
    wf = _create(client, editor_headers, [{"key": "a", "type": "shell", "command": "true"}])
    run = client.post(f"/api/workflows/{wf['id']}/trigger", headers=editor_headers).json()
    _wait(client, editor_headers, run["run_id"])
    assert client.delete(f"/api/workflows/{wf['id']}", headers=admin_headers).status_code == 200
