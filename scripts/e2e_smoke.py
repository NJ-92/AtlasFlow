#!/usr/bin/env python3
"""
AtlasFlow end-to-end smoke test: exercises every pillar against a RUNNING stack
(`docker compose up -d`) through the public HTTP API, the same way the UI does.

Usage:
    python3 scripts/e2e_smoke.py [--base http://localhost:8000] [--password atlasflow-admin]
                                 [--skip-spark] [--only sql,volumes,...]

Exit code 0 = every check passed. Stdlib only, so it runs anywhere Python 3.9+ exists.
Each run uses fresh, uniquely-suffixed object names, so it is safe to re-run against the
same stack. Objects it creates are deleted at the end where an API exists for that.
"""
import argparse
import json
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
import uuid

RESULTS = []


class Fail(Exception):
    pass


class Client:
    def __init__(self, base, token=None):
        self.base = base.rstrip("/")
        self.token = token

    def req(self, method, path, body=None, form=None, files=None, expect=(200,), raw=False, timeout=300, headers=None):
        url = path if path.startswith("http") else self.base + path
        hdrs = dict(headers or {})
        if self.token and "Authorization" not in hdrs:
            hdrs["Authorization"] = "Bearer " + self.token
        data = None
        if files or form is not None:
            boundary = "----atlasflow" + uuid.uuid4().hex
            parts = []
            for k, v in (form or {}).items():
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
            for k, (fname, content) in (files or {}).items():
                parts.append(
                    f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{fname}"\r\n'
                    f"Content-Type: application/octet-stream\r\n\r\n".encode() + content + b"\r\n"
                )
            parts.append(f"--{boundary}--\r\n".encode())
            data = b"".join(parts)
            hdrs["Content-Type"] = f"multipart/form-data; boundary={boundary}"
        elif body is not None:
            data = json.dumps(body).encode()
            hdrs["Content-Type"] = "application/json"
        r = urllib.request.Request(url, data=data, method=method, headers=hdrs)
        try:
            with urllib.request.urlopen(r, timeout=timeout) as resp:
                status, content = resp.status, resp.read()
        except urllib.error.HTTPError as e:
            status, content = e.code, e.read()
        if status not in expect:
            raise Fail(f"{method} {path} -> HTTP {status} (expected {expect}): {content[:800]!r}")
        if raw:
            return content
        try:
            return json.loads(content) if content else None
        except ValueError:
            return content


def login_token(c, username, password):
    """Logs in, waiting out the API's 5-logins-per-minute limit if a previous run hit it."""
    for _ in range(8):
        r = c.req("POST", "/api/auth/login", {"username": username, "password": password}, expect=(200, 429))
        if isinstance(r, dict) and r.get("access_token"):
            return r
        time.sleep(15)
    raise Fail("login still rate limited after 2 minutes")


def check(name, group):
    def deco(fn):
        fn._check = (name, group)
        return fn
    return deco


def run_check(name, fn, *a):
    t0 = time.time()
    try:
        out = fn(*a)
        RESULTS.append((name, True, time.time() - t0, out or ""))
        print(f"  PASS  {name}  ({time.time() - t0:.1f}s){'  ' + str(out) if out else ''}", flush=True)
        return True
    except Exception as e:  # noqa: BLE001 - a smoke test reports every failure and keeps going
        detail = str(e) if isinstance(e, Fail) else traceback.format_exc(limit=3)
        RESULTS.append((name, False, time.time() - t0, detail))
        print(f"  FAIL  {name}  ({time.time() - t0:.1f}s)\n        {detail[:1500]}", flush=True)
        return False


def wait_run(c, run_id, timeout=600):
    deadline = time.time() + timeout
    while time.time() < deadline:
        r = c.req("GET", f"/api/runs/{run_id}")
        if r["status"] not in ("pending", "running"):
            return r
        time.sleep(3)
    raise Fail(f"run {run_id} did not finish within {timeout}s")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--username", default="admin")
    ap.add_argument("--password", default="atlasflow-admin")
    ap.add_argument("--skip-spark", action="store_true", help="skip checks that need the Spark cluster")
    ap.add_argument("--only", default="", help="comma-separated groups to run")
    args = ap.parse_args()
    only = set(filter(None, args.only.split(",")))
    sfx = uuid.uuid4().hex[:6]
    st = {}  # shared state between checks

    anon = Client(args.base)
    admin = Client(args.base)

    def want(group):
        if args.skip_spark and group in ("spark", "workflows", "pipelines", "governance", "dashboards", "alerts", "sharing", "cancel"):
            return False
        return not only or group in only or group == "core"

    print(f"AtlasFlow e2e smoke against {args.base} (suffix {sfx})")

    # ---- core ----
    def health():
        anon.req("GET", "/api/health")
    run_check("health endpoint", health)

    def login():
        r = login_token(anon, args.username, args.password)
        admin.token = r["access_token"]
        if r["role"] != "admin":
            raise Fail("bootstrap user is not admin")
    if not run_check("admin login", login):
        return summarize()

    def bad_login_rejected():
        anon.req("POST", "/api/auth/login", {"username": args.username, "password": "wrong-" + sfx}, expect=(401, 429))
    run_check("wrong password rejected", bad_login_rejected)

    def unauth_rejected():
        anon.req("GET", "/api/tables", expect=(401, 403))
    run_check("unauthenticated API call rejected", unauth_rejected)

    def diagnostics():
        d = admin.req("GET", "/api/diagnostics")
        bad = [k for k, v in d.items() if v is False]
        if bad and not args.skip_spark:
            raise Fail(f"diagnostics failing checks: {bad}")
        return f"{d.get('spark_workers_alive')} Spark workers alive"
    run_check("diagnostics all green", diagnostics)

    def users():
        for role in ("editor", "viewer"):
            admin.req("POST", "/api/auth/users", {"username": f"e2e_{role}_{sfx}", "password": "E2e-pass-" + sfx, "role": role})
            c = Client(args.base)
            c.token = login_token(anon, f"e2e_{role}_{sfx}", "E2e-pass-" + sfx)["access_token"]
            st[role] = c
    run_check("create editor + viewer users and log in", users)

    def viewer_cannot_write():
        if "viewer" not in st or not st["viewer"].token:
            raise Fail("viewer login unavailable (rate limited?)")
        st["viewer"].req("POST", "/api/secrets", {"name": "x" + sfx, "value": "y"}, expect=(403,))
    run_check("RBAC: viewer cannot write", viewer_cannot_write)

    # ---- every list endpoint must serialize (catches response-model drift) ----
    list_paths = [
        "/api/auth/users", "/api/auth/me", "/api/workflows", "/api/secrets", "/api/tables", "/api/metrics",
        "/api/volumes", "/api/dashboards", "/api/alerts", "/api/genie/config", "/api/genie/history",
        "/api/notebooks", "/api/ingestion/sources", "/api/lakebase/tables", "/api/sharing/shares",
        "/api/cluster-policies", "/api/pipelines", "/api/ai-gateway/routes", "/api/ai-gateway/logs",
        "/api/git-repos", "/api/auth/tokens", "/api/auth/scopes", "/api/feature-tables",
        "/api/models/deployments", "/api/cluster/status", "/api/cluster/autoscaler/status",
        "/api/billing/config", "/api/billing/usage-report", "/api/sql/history", "/api/audit-logs",
        "/api/operations", "/api/auth/sso/config", "/api/license",
    ]
    for p in list_paths:
        run_check(f"GET {p}", lambda p=p: admin.req("GET", p) and None)

    # ---- secrets ----
    if want("secrets"):
        def secrets():
            s = admin.req("POST", "/api/secrets", {"name": f"e2e_secret_{sfx}", "value": "s3cr3t"})
            listed = admin.req("GET", "/api/secrets")
            if "s3cr3t" in json.dumps(listed):
                raise Fail("secret value leaked in list response")
            admin.req("DELETE", f"/api/secrets/{s['id']}")
        run_check("secrets: create, list (value hidden), delete", secrets)

    # ---- volumes (local filesystem storage, replaced MinIO) ----
    if want("volumes"):
        def volumes():
            v = admin.req("POST", "/api/volumes", {"name": f"e2e_vol_{sfx}"})
            vid = v["id"]
            admin.req("POST", f"/api/volumes/{vid}/mkdir?path=&name=raw")
            admin.req("POST", f"/api/volumes/{vid}/upload", form={"path": "raw"}, files={"file": ("hello.txt", b"hello atlasflow")})
            entries = admin.req("GET", f"/api/volumes/{vid}/browse?path=raw")
            if [e["name"] for e in entries] != ["hello.txt"]:
                raise Fail(f"unexpected browse result {entries}")
            body = admin.req("GET", f"/api/volumes/{vid}/download?path=raw/hello.txt", raw=True)
            if body != b"hello atlasflow":
                raise Fail(f"download returned {body!r}")
            admin.req("GET", f"/api/volumes/{vid}/browse?path=../../etc", expect=(400,))
            admin.req("GET", f"/api/volumes/{vid}/download?path=../../../etc/passwd", expect=(400, 404))
            admin.req("POST", f"/api/volumes/{vid}/upload", form={"path": "../.."}, files={"file": ("x.txt", b"x")}, expect=(400,))
            admin.req("DELETE", f"/api/volumes/{vid}/object?path=raw/hello.txt&is_dir=false")
            admin.req("DELETE", f"/api/volumes/{vid}")
        run_check("volumes: mkdir, upload, browse, download, traversal blocked, delete", volumes)

    # ---- lakebase (Postgres OLTP) ----
    if want("lakebase"):
        def lakebase():
            t = admin.req("POST", "/api/lakebase/tables", {"name": f"e2e_orders_{sfx}", "columns": [
                {"name": "qty", "type": "integer"}, {"name": "item", "type": "text"}]})
            admin.req("POST", f"/api/lakebase/tables/{t['id']}/rows", {"values": {"qty": 1, "item": "widget"}})
            rows = admin.req("GET", f"/api/lakebase/tables/{t['id']}/rows")
            if "widget" not in json.dumps(rows):
                raise Fail(f"inserted row not returned: {rows}")
            st["lakebase_id"] = t["id"]
        run_check("lakebase: create table, insert, read", lakebase)

    # ---- PATs + scopes ----
    if want("tokens"):
        def pats():
            lic = admin.req("GET", "/api/license")
            scope_names = admin.req("GET", "/api/auth/scopes")["scopes"]
            read_scope = "tables:read" if "tables:read" in scope_names else scope_names[0]
            if "pat_scopes" not in lic["features"]:
                admin.req("POST", "/api/auth/tokens", {"name": f"e2e_s_{sfx}", "scopes": [read_scope]}, expect=(402,))
                t = admin.req("POST", "/api/auth/tokens", {"name": f"e2e_{sfx}", "scopes": ["all"], "expires_in_days": 1})
                pc = Client(args.base, t["token"])
                pc.req("GET", "/api/tables")
                admin.req("DELETE", f"/api/auth/tokens/{t['id']}")
                pc.req("GET", "/api/tables", expect=(401,))
                return "Community edition: scoped tokens correctly gated (402); full token works and revokes"
            t = admin.req("POST", "/api/auth/tokens", {"name": f"e2e_{sfx}", "scopes": [read_scope], "expires_in_days": 1})
            pc = Client(args.base, t["token"])
            pc.req("POST", "/api/secrets", {"name": "nope" + sfx, "value": "x"}, expect=(403,))
            admin.req("DELETE", f"/api/auth/tokens/{t['id']}")
            pc.req("GET", "/api/tables", expect=(401,))
            return f"scope '{read_scope}' could not write; revoked token rejected"
        run_check("PAT: scoped token narrows access, revoke works", pats)

    # ---- policies ----
    if want("policies"):
        run_check("cluster policy create", lambda: admin.req("POST", "/api/cluster-policies", {
            "name": f"e2e_policy_{sfx}", "max_timeout_seconds": 600, "max_retries": 1}) and None)

    # ---- spark-backed: tables, SQL, governance ----
    if want("spark"):
        csv = b"id,region,amount,ssn\n1,public,10.5,111\n2,private,20,222\n3,public,7.25,333\n"

        def upload():
            t = admin.req("POST", "/api/tables/upload", form={"name": f"e2e_sales_{sfx}", "file_format": "csv"},
                          files={"file": ("sales.csv", csv)}, timeout=900)
            st["table"] = t
            if t.get("row_count") != 3:
                raise Fail(f"expected 3 rows, got {t.get('row_count')}")
            return f"{t['row_count']} rows -> {t['path']}"
        run_check("upload CSV -> Delta table", upload)

        def sql():
            r = admin.req("POST", "/api/sql/query", {
                "sql": f"SELECT region, SUM(amount) AS total FROM e2e_sales_{sfx} WHERE amount > :min GROUP BY region ORDER BY region",
                "params": {"min": "1"}}, timeout=600)
            got = {row["region"]: row["total"] for row in r["rows"]}
            if got != {"private": 20.0, "public": 17.75}:
                raise Fail(f"wrong SQL result {got}")
        run_check("SQL query with named parameter", sql)

    if want("governance") and "table" in st:
        def row_col_security():
            tid = st["table"]["id"]
            admin.req("POST", f"/api/tables/{tid}/row-filter", {"role": "editor", "filter_expr": "region = 'public'"})
            admin.req("POST", f"/api/tables/{tid}/column-mask", {"column": "ssn", "unmask_role": "admin"})
            r = st["editor"].req("POST", "/api/sql/query", {"sql": f"SELECT id, ssn FROM e2e_sales_{sfx} ORDER BY id"}, timeout=600)
            ids = [row["id"] for row in r["rows"]]
            ssns = [row["ssn"] for row in r["rows"]]
            if ids != [1, 3] or any(s is not None for s in ssns):
                raise Fail(f"editor saw ids={ids} ssn={ssns}; expected [1,3] and masked")
            return "editor sees only public rows, ssn masked"
        run_check("row filter + column mask enforced for editor", row_col_security)

    if want("dashboards") and "table" in st:
        def dashboards():
            d = admin.req("POST", "/api/dashboards", {"name": f"e2e_dash_{sfx}", "tiles": [
                {"title": "By region", "sql": f"SELECT region, COUNT(*) AS n FROM e2e_sales_{sfx} GROUP BY region"}]})
            admin.req("POST", f"/api/dashboards/{d['id']}/refresh", timeout=600)
            admin.req("DELETE", f"/api/dashboards/{d['id']}")
        run_check("dashboard create + refresh", dashboards)

    if want("alerts") and "table" in st:
        def alerts():
            a = admin.req("POST", "/api/alerts", {"name": f"e2e_alert_{sfx}", "sql": f"SELECT COUNT(*) AS n FROM e2e_sales_{sfx}",
                                                  "value_column": "n", "operator": ">", "threshold": "1"})
            admin.req("POST", f"/api/alerts/{a['id']}/check", timeout=600)
            h = admin.req("GET", f"/api/alerts/{a['id']}/history")
            if not h:
                raise Fail("alert check produced no history")
            admin.req("DELETE", f"/api/alerts/{a['id']}")
            return f"triggered={h[0].get('triggered')}"
        run_check("alert create + check + history", alerts)

    if want("sharing") and "table" in st:
        def sharing():
            s = admin.req("POST", "/api/sharing/shares", {"name": f"e2e_share_{sfx}"})
            admin.req("POST", f"/api/sharing/shares/{s['id']}/tables", {"table_name": f"e2e_sales_{sfx}"})
            rec = admin.req("POST", f"/api/sharing/shares/{s['id']}/recipients", {"name": f"e2e_rec_{sfx}"})
            prof = admin.req("GET", f"/api/sharing/shares/{s['id']}/recipients/{rec['id']}/profile")
            rc = Client(args.base, prof["bearerToken"])
            shares = rc.req("GET", "/delta-sharing/shares")
            tables = rc.req("GET", f"/delta-sharing/shares/e2e_share_{sfx}/schemas/default/tables")
            q = rc.req("POST", f"/delta-sharing/shares/e2e_share_{sfx}/schemas/default/tables/e2e_sales_{sfx}/query", {}, raw=True)
            lines = [json.loads(x) for x in q.decode().splitlines() if x.strip()]
            files = [x for x in lines if "file" in x]
            if not files:
                raise Fail(f"query returned no files: {lines[:3]}")
            data = Client(args.base).req("GET", files[0]["file"]["url"], raw=True)
            if not data.startswith(b"PAR1"):
                raise Fail("shared file is not a Parquet file")
            Client(args.base, "bogus").req("GET", "/delta-sharing/shares", expect=(401,))
            st["share_id"] = s["id"]
            admin.req("DELETE", f"/api/tables/{st['table']['id']}", expect=(409,))
            return f"{len(shares['items'])} share, {len(tables['items'])} table, {len(files)} file(s) downloadable"
        run_check("Delta Sharing: share, recipient, protocol list/query/download", sharing)

    if want("pipelines") and "table" in st:
        def pipelines():
            p = admin.req("POST", "/api/pipelines", {"name": f"e2e_pipe_{sfx}", "tables": [
                {"table_name": f"e2e_pipe_out_{sfx}", "sql": f"SELECT region, SUM(amount) AS total FROM e2e_sales_{sfx} GROUP BY region"}]})
            r = admin.req("POST", f"/api/pipelines/{p['id']}/run", timeout=900)
            if r.get("last_run_status") not in ("success", "succeeded", "ok"):
                raise Fail(f"pipeline status {r.get('last_run_status')}: {json.dumps(r)[:600]}")
            st["pipeline_id"] = p["id"]
        run_check("declarative pipeline run materializes table", pipelines)

    if want("lakebase") and want("spark") and "lakebase_id" in st:
        def lakebase_sync():
            r = admin.req("POST", f"/api/lakebase/tables/{st['lakebase_id']}/sync", timeout=900)
            return str(r)[:120]
        run_check("lakebase sync to Delta", lakebase_sync)

    if want("workflows"):
        def workflow():
            wf = admin.req("POST", "/api/workflows", {"name": f"e2e_wf_{sfx}", "tasks": [
                {"key": "extract", "type": "shell", "command": "echo 'ATLASFLOW_OUTPUT_JSON:{\"n\": 3}'"},
                {"key": "py", "type": "python", "command": "print('hello from python task')", "depends_on": ["extract"]},
                {"key": "q", "type": "sql", "command": "SELECT 1 AS one", "depends_on": ["py"]},
            ]})
            run = admin.req("POST", f"/api/workflows/{wf['id']}/trigger")
            r = wait_run(admin, run["run_id"])
            if r["status"] != "success":
                raise Fail(f"run ended {r['status']}: {[(t.get('task_key'), t.get('status')) for t in r['task_runs']]}")
            st["wf_id"] = wf["id"]
            return f"{len(r['task_runs'])} tasks succeeded"
        run_check("workflow DAG (shell -> python -> sql) runs to success", workflow)

    if want("cancel"):
        def cancel():
            op = f"e2e_cancel_{sfx}"
            res = {}

            def bg():
                try:
                    res["resp"] = admin.req("POST", "/api/sql/query", {"sql": "SELECT COUNT(*) FROM range(50000000000)", "operation_id": op},
                                            expect=(200, 400, 409, 499), timeout=600)
                except Exception as e:  # noqa: BLE001
                    res["err"] = e
            th = threading.Thread(target=bg)
            th.start()
            deadline = time.time() + 120
            while time.time() < deadline:
                ops = admin.req("GET", "/api/operations")
                if op in json.dumps(ops):
                    break
                time.sleep(1)
            else:
                raise Fail("operation never appeared in /api/operations")
            admin.req("POST", f"/api/operations/{op}/cancel")
            th.join(60)
            if th.is_alive():
                raise Fail("query still running 60s after cancel")
            if "rows" in (res.get("resp") or {}):
                raise Fail("query completed normally; cancel had no effect")
            return str(res.get("resp", res.get("err")))[:100]
        run_check("cancel a running SQL query", cancel)

    # ---- MLflow artifacts (no MinIO) ----
    if want("mlflow"):
        def mlflow_artifacts():
            code = (
                "import mlflow, tempfile, os\n"
                f"mlflow.set_experiment('e2e_{sfx}')\n"
                "with mlflow.start_run() as r:\n"
                "    mlflow.log_metric('acc', 0.9)\n"
                "    p = os.path.join(tempfile.mkdtemp(), 'note.txt'); open(p, 'w').write('artifact ok')\n"
                "    mlflow.log_artifact(p)\n"
                "    arts = [a.path for a in mlflow.MlflowClient().list_artifacts(r.info.run_id)]\n"
                "print('ARTS', arts)\n"
            )
            r = admin.req("POST", "/api/python/run", {"code": code}, timeout=300)
            if not r["success"] or "note.txt" not in r["logs"]:
                raise Fail(f"mlflow artifact logging failed: {r['logs'][-1200:]}")
        run_check("MLflow: log metric + artifact via proxied artifact store", mlflow_artifacts)

    # ---- cleanup ----
    def cleanup():
        if "wf_id" in st:
            admin.req("DELETE", f"/api/workflows/{st['wf_id']}", expect=(200, 404))
        if "pipeline_id" in st:
            admin.req("DELETE", f"/api/pipelines/{st['pipeline_id']}", expect=(200, 404))
        if "share_id" in st:
            admin.req("DELETE", f"/api/sharing/shares/{st['share_id']}")
        if "table" in st:
            admin.req("DELETE", f"/api/tables/{st['table']['id']}", expect=(200, 404))
        for t in admin.req("GET", "/api/tables"):
            if t["name"].endswith(sfx) and t["name"].startswith(("e2e_pipe_out_", "lakebase_e2e_")):
                admin.req("DELETE", f"/api/tables/{t['id']}", expect=(200, 404, 409))
        if "lakebase_id" in st:
            admin.req("DELETE", f"/api/lakebase/tables/{st['lakebase_id']}", expect=(200, 404))
    run_check("cleanup", cleanup)

    run_check("audit log recorded activity", lambda: (len(admin.req("GET", "/api/audit-logs")) > 0) or (_ for _ in ()).throw(Fail("empty audit log")))
    return summarize()


def summarize():
    passed = sum(1 for r in RESULTS if r[1])
    failed = [r for r in RESULTS if not r[1]]
    print(f"\n{passed}/{len(RESULTS)} checks passed")
    for name, _, _, detail in failed:
        print(f"  FAILED: {name}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
