"""
Each runner executes one task and returns (success: bool, logs: str, output: dict).

`output` is what Databricks calls "task values" - small JSON a task can hand to
downstream tasks (see executor.py's `upstream` context, and secrets_resolver.py's
`{{task.key.field}}` placeholder resolution). Conventions per task type:

  - python:       whatever the task's code assigns to a variable named `task_output`
  - shell:         a line of stdout starting with `ATLASFLOW_OUTPUT_JSON:` (last one wins)
  - spark_submit:  same convention as shell - your job script prints that line
  - sql:           automatic - the query's result rows/columns become the output
  - notebook:      not supported yet (papermill notebooks don't expose this today)

Task types map to real backing systems, not reimplementations:
  - spark_submit / sql -> real Apache Spark cluster, with Delta Lake auto-attached
  - Any task type can call MLflow (MLFLOW_TRACKING_URI is set in the environment)
    to log experiments/models against the real MLflow server
"""
import os
import json
import threading
import subprocess
import traceback
import tempfile

SPARK_MASTER_URL = os.getenv("SPARK_MASTER_URL", "spark://spark-master:7077")
SPARK_JOB_MAX_CORES = os.getenv("ATLASFLOW_SPARK_JOB_MAX_CORES", "2")
SPARK_EXECUTOR_MEMORY = os.getenv("ATLASFLOW_SPARK_EXECUTOR_MEMORY", "1g")
NOTEBOOK_OUTPUT_DIR = os.getenv("NOTEBOOK_OUTPUT_DIR", "/data/notebook_runs")
# Delta Lake and the Postgres JDBC driver are baked into the image's Spark jars directory
# (see backend/fetch_jars.py). This optional env var adds more Maven packages to every job.
SPARK_EXTRA_PACKAGES = os.getenv("SPARK_EXTRA_PACKAGES", "")
OUTPUT_MARKER = "ATLASFLOW_OUTPUT_JSON:"

_spark_task_lock = threading.Lock()
_spark_task_count = 0

# --- cancellation support ---------------------------------------------------
# Every long-running subprocess registers itself here under an operation id, so a
# user can stop it from the UI. Without this, a runaway query/upload could only be
# waited out or killed by restarting the container.
_process_registry = {}          # operation_id -> subprocess.Popen
_cancelled_operations = set()   # operation ids explicitly cancelled
_registry_lock = threading.Lock()


def register_process(operation_id: str, proc):
    if not operation_id:
        return
    with _registry_lock:
        _process_registry[operation_id] = proc


def unregister_process(operation_id: str):
    if not operation_id:
        return
    with _registry_lock:
        _process_registry.pop(operation_id, None)
        _cancelled_operations.discard(operation_id)


def cancel_operation(operation_id: str) -> bool:
    """Terminates the subprocess for `operation_id`. Returns True if something was
    actually running and got signalled."""
    with _registry_lock:
        proc = _process_registry.get(operation_id)
        _cancelled_operations.add(operation_id)
    if not proc:
        return False
    try:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()  # escalate if it ignores SIGTERM
        return True
    except Exception:
        return False


def was_cancelled(operation_id: str) -> bool:
    with _registry_lock:
        return operation_id in _cancelled_operations


def list_running_operations() -> list:
    with _registry_lock:
        return list(_process_registry.keys())


# --- isolation for user-supplied code ------------------------------------------
# Python and shell tasks run code written by editors. They must not be able to read the
# platform's own credentials (JWT signing secret, encryption key, database password,
# Stripe/Anthropic keys) - with the JWT secret an editor could mint an admin token.
# So user code always runs in a child process with those variables removed, and (when the
# backend runs as root, as in the default container) as an unprivileged user, which also
# stops it reading /proc/1/environ of the API server.
#
# Honest limit: this is process-level isolation inside the backend container, not a
# separate sandbox/VM. Code still shares the container's filesystem (read-only for the
# unprivileged user where files are root-owned) and network.
_SENSITIVE_ENV_EXACT = {"DATABASE_URL", "POSTGRES_PASSWORD", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"}
_SENSITIVE_ENV_MARKERS = ("SECRET", "PASSWORD", "TOKEN", "API_KEY", "ENCRYPTION_KEY", "PRIVATE", "X509_CERT")
TASK_RUN_AS_USER = os.getenv("ATLASFLOW_TASK_RUN_AS_USER", "nobody")


def scrubbed_env(extra: dict = None) -> dict:
    """os.environ minus anything that looks like a platform credential."""
    env = {}
    for k, v in os.environ.items():
        ku = k.upper()
        if ku in _SENSITIVE_ENV_EXACT or any(m in ku for m in _SENSITIVE_ENV_MARKERS):
            continue
        env[k] = v
    env.update(extra or {})
    return env


def _demote_preexec():
    """Returns a preexec_fn that drops to TASK_RUN_AS_USER, or None if not possible."""
    if not TASK_RUN_AS_USER or os.name != "posix" or os.geteuid() != 0:
        return None
    import pwd
    try:
        pw = pwd.getpwnam(TASK_RUN_AS_USER)
    except KeyError:
        return None

    def _drop():
        os.setgroups([])
        os.setgid(pw.pw_gid)
        os.setuid(pw.pw_uid)
    return _drop


def _user_code_env(extra: dict = None) -> dict:
    home = tempfile.mkdtemp(prefix="atlasflow-task-")
    os.chmod(home, 0o777)
    return scrubbed_env({"HOME": home, "TMPDIR": home, "MPLCONFIGDIR": home, **(extra or {})})


def _run_cancellable(cli: list, timeout: int, env: dict, operation_id: str = None, demote: bool = False, stdin_text: str = None):
    """Runs a subprocess via Popen (not subprocess.run) so it stays killable, and
    registers it for cancellation. Returns (returncode, combined_output)."""
    proc = subprocess.Popen(
        cli, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env,
        stdin=subprocess.PIPE if stdin_text is not None else None,
        preexec_fn=_demote_preexec() if demote else None,
        cwd=env.get("HOME") if demote else None,
    )
    register_process(operation_id, proc)
    try:
        out, _ = proc.communicate(input=stdin_text, timeout=timeout)
        if operation_id and was_cancelled(operation_id):
            return -1, (out or "") + "\n[Operation cancelled by user]"
        return proc.returncode, out or ""
    except subprocess.TimeoutExpired:
        proc.kill()
        out, _ = proc.communicate()
        return -1, (out or "") + f"\n[Timed out after {timeout}s]"
    finally:
        unregister_process(operation_id)


def running_spark_task_count() -> int:
    """Read by app/autoscaler.py to decide whether more Spark worker capacity is needed."""
    with _spark_task_lock:
        return _spark_task_count


def _extract_output_from_text(text: str) -> dict:
    """Finds the last ATLASFLOW_OUTPUT_JSON: line in captured output, if any."""
    output = {}
    for line in text.splitlines():
        if line.strip().startswith(OUTPUT_MARKER):
            try:
                output = json.loads(line.strip()[len(OUTPUT_MARKER):])
            except json.JSONDecodeError:
                pass  # malformed - ignore rather than fail the whole task
    return output


_PYTHON_WRAPPER = r"""
import json, sys
payload = json.loads(sys.stdin.read())
ns = dict(payload["params"])
exec(compile(payload["code"], "<task>", "exec"), {"__name__": "__main__"}, ns)
out = ns.get("task_output", {})
if not isinstance(out, dict):
    out = {"value": out}
try:
    print("ATLASFLOW_OUTPUT_JSON:" + json.dumps(out, default=str))
except Exception as e:
    print("ATLASFLOW_OUTPUT_JSON:" + json.dumps({"error": "task_output not JSON-serializable: %s" % e}))
"""


def run_python(command: str, params: dict) -> tuple[bool, str, dict]:
    """Executes a python snippet in an isolated child process (see "isolation" above).
    `command` is source code; `params` are injected into its namespace as variables,
    including `upstream` (task values from dependencies). Assign to `task_output` to
    pass values downstream (must be JSON-serializable)."""
    import sys
    user_params = {k: v for k, v in params.items() if not k.startswith("_")}
    try:
        stdin_text = json.dumps({"code": command, "params": user_params}, default=str)
    except (TypeError, ValueError) as e:
        return False, f"Task parameters are not JSON-serializable: {e}", {}
    returncode, logs = _run_cancellable(
        [sys.executable, "-c", _PYTHON_WRAPPER], params.get("_timeout", 3600), _user_code_env(),
        params.get("_operation_id"), demote=True, stdin_text=stdin_text,
    )
    output = _extract_output_from_text(logs)
    clean_logs = "\n".join(l for l in logs.splitlines() if not l.strip().startswith(OUTPUT_MARKER))
    return returncode == 0, clean_logs, output


def run_shell(command: str, params: dict) -> tuple[bool, str, dict]:
    env = _user_code_env({k: str(v) for k, v in params.items() if not k.startswith("_")})
    # upstream task values are available to shell scripts as an env var
    env["ATLASFLOW_UPSTREAM_JSON"] = json.dumps(params.get("upstream", {}))
    returncode, logs = _run_cancellable(
        ["/bin/sh", "-c", command], params.get("_timeout", 3600), env, params.get("_operation_id"), demote=True,
    )
    return returncode == 0, logs, _extract_output_from_text(logs)


def run_spark_submit(command: str, params: dict) -> tuple[bool, str, dict]:
    """`command` is the path to a .py Spark job (mounted into the container /jobs volume).
    `params.args` (list) are passed through as CLI args to the job. Delta Lake support
    is on the classpath (baked into the image) so any job can read/write Delta tables without extra config.
    `params.extra_packages` (list of Maven coordinates) lets a job pull in additional
    dependencies - e.g. a JDBC driver for the Data Ingestion wizard's database sources."""
    args = params.get("args", [])
    packages = [p for p in SPARK_EXTRA_PACKAGES.split(",") if p.strip()]
    packages += [p for p in (params.get("extra_packages") or []) if p]
    cli = [
        "spark-submit",
        "--master", SPARK_MASTER_URL,
        "--deploy-mode", "client",
        *(["--packages", ",".join(packages)] if packages else []),
        "--conf", "spark.sql.extensions=io.delta.sql.DeltaSparkSessionExtension",
        "--conf", "spark.sql.catalog.spark_catalog=org.apache.spark.sql.delta.catalog.DeltaCatalog",
        # Cap each job's share of the shared standalone cluster. Without a cap, Spark
        # standalone gives the first app every free core and later jobs sit in WAITING
        # forever (this is what made SQL/uploads "hang" when the Thrift server was up).
        "--conf", f"spark.cores.max={params.get('max_cores') or SPARK_JOB_MAX_CORES}",
        "--conf", f"spark.executor.memory={params.get('executor_memory') or SPARK_EXECUTOR_MEMORY}",
        command,
        *[str(a) for a in args],
    ]
    env = scrubbed_env()
    env["ATLASFLOW_UPSTREAM_JSON"] = json.dumps(params.get("upstream", {}))
    global _spark_task_count
    with _spark_task_lock:
        _spark_task_count += 1
    try:
        returncode, logs = _run_cancellable(
            cli, params.get("_timeout", 7200), env, params.get("_operation_id")
        )
        return returncode == 0, logs, _extract_output_from_text(logs)
    finally:
        with _spark_task_lock:
            _spark_task_count -= 1


def run_sql(command: str, params: dict) -> tuple[bool, str, dict]:
    """`command` is a raw SQL string, executed via Spark SQL against Delta tables in the
    lakehouse (the same engine Databricks SQL warehouses use under the hood). Results are
    captured as structured task output (columns/rows/row_count), truncated to `params.limit`
    rows (default 200) so large result sets don't bloat run history.

    `params.sql_params` (dict) binds named :paramName tokens in the SQL, the same
    substitution the SQL tab and Genie use - see app/catalog.py's substitute_params."""
    from .catalog import substitute_params
    resolved_command = substitute_params(command, params.get("sql_params", {}))

    limit = params.get("limit", 200)
    with tempfile.NamedTemporaryFile(mode="w", suffix=".sql", delete=False, dir=os.getenv("ATLASFLOW_JOBS_DIR", "/jobs")) as f:
        f.write(resolved_command)
        sql_path = f.name
    try:
        sql_params = dict(params)
        sql_params["args"] = ["--sql-file", sql_path, "--limit", str(limit)]
        sql_params["_operation_id"] = params.get("_operation_id")
        success, logs, output = run_spark_submit("/jobs/run_sql.py", sql_params)
        return success, logs, output
    finally:
        try:
            os.remove(sql_path)
        except OSError:
            pass


def run_notebook(command: str, params: dict) -> tuple[bool, str, dict]:
    """`command` is the path to a .ipynb file. Executes it with papermill in an isolated
    child process (same credential scrubbing as python/shell tasks), injecting `params`
    as notebook parameters. The executed copy is saved to NOTEBOOK_OUTPUT_DIR."""
    import sys
    import shutil
    os.makedirs(NOTEBOOK_OUTPUT_DIR, exist_ok=True)
    env = _user_code_env()
    work_out = os.path.join(env["HOME"], os.path.basename(command))
    user_params = {k: v for k, v in params.items() if not k.startswith("_")}
    cli = [sys.executable, "-m", "papermill", command, work_out, "--log-output",
           "-y", json.dumps(user_params, default=str)]
    returncode, logs = _run_cancellable(cli, params.get("_timeout", 3600), env, params.get("_operation_id"), demote=True)
    out_path = os.path.join(NOTEBOOK_OUTPUT_DIR, os.path.basename(command))
    if os.path.exists(work_out):
        shutil.copyfile(work_out, out_path)
    if returncode == 0:
        return True, logs + f"\nNotebook executed successfully. Output saved to {out_path}", {}
    return False, logs, {}


RUNNERS = {
    "python": run_python,
    "shell": run_shell,
    "spark_submit": run_spark_submit,
    "sql": run_sql,
    "notebook": run_notebook,
}
