# AtlasFlow — Troubleshooting

## Start here: the diagnostics endpoint

Nearly every "SQL doesn't run" / "upload doesn't work" problem has the same small set of
root causes, because **SQL queries, table uploads, ingestion, and pipelines all run
through `spark-submit`**. If one is broken, they're usually all broken for the same
reason.

Log in, then open:

```
http://localhost:8000/api/diagnostics
```

(You need an `editor` or `admin` token — easiest is to open the browser devtools Network
tab on any AtlasFlow page, copy the `Authorization` header, and reuse it; or use
`/docs` and authorize there.)

It reports each dependency in turn. Match the failing field below.

---

## `java_found: false` or `java_home: (not set)`

**Cause**: `spark-submit` can't find Java. This was a real bug in earlier builds — the
JRE was installed but `JAVA_HOME` was never set, which makes pyspark's launcher fail,
sometimes with a confusing or empty error.

**Fix**: rebuild the backend image (the Dockerfile now sets `JAVA_HOME` explicitly):
```bash
docker compose build --no-cache backend
docker compose up -d
```

---

## `maven_reachable: no` or `delta_jars_present: false`

Since v0.9.1 the Delta Lake and PostgreSQL JDBC jars are downloaded **once, at image
build time** (checksum-verified, see `backend/fetch_jars.py` and `spark/fetch_jars.py`)
and baked into the images. Running AtlasFlow does not need Maven Central, except for
MySQL ingestion, whose GPL driver is fetched on first use. So `maven_reachable: no` is
only a problem if you ingest from MySQL.

**`delta_jars_present: false`** means the backend image was built by an older version.
Rebuild it: `docker compose build backend spark-master` then `docker compose up -d`.

**If the build itself fails downloading jars** (corporate proxy, firewall, offline):
- Allow `repo1.maven.org`, or pass your proxy to the build:
  `docker compose build --build-arg HTTPS_PROXY=http://your-proxy:port`
- Or use an internal Maven mirror: `docker compose build --build-arg MAVEN_REPO_URL=https://your-mirror/maven2`

---

## `spark_master_reachable: false` or `spark_workers_alive: 0`

**Cause**: the Spark cluster isn't up, or came up after the backend.

**Fix**:
```bash
docker compose ps                    # are spark-master / spark-worker-1/2 running?
docker compose logs spark-master     # any startup errors?
docker compose restart spark-master spark-worker-1 spark-worker-2
```
Check `http://localhost:8080` — you should see 2 workers listed as ALIVE.

---

## `path_jobs_writable: false` or `path_data_writable: false`

**Cause**: the backend writes temporary SQL files into `/jobs` and table data into
`/data`. On some Docker setups (especially SELinux-enabled Linux, or Windows with
certain drive-sharing configs), bind mounts come up read-only.

**Fix (Linux/SELinux)**: add `:z` to the bind mounts in `docker-compose.yml`, e.g.
`- ./spark_jobs:/jobs:z`.
**Fix (Windows)**: in Docker Desktop → Settings → Resources → File Sharing, make sure
the drive holding the `atlasflow` folder is shared.

---

## First query/upload is extremely slow, then works

**Expected on a fresh install** if the build-time package pre-warm didn't succeed —
the first Spark job downloads several hundred MB of JARs. The shared `ivy-cache` volume
means this happens once, not per query. If you want to force it up front:
```bash
docker compose build --no-cache backend
```

---

## Stopping a stuck query or upload

Every SQL query and table upload now has a **Stop** button that appears while it's
running. It terminates the actual underlying `spark-submit` process (SIGTERM, escalating
to SIGKILL after 10s) — not just a UI-side cancel that leaves the job running.

You can also see what's running and cancel via API:
```
GET  /api/operations                      # list running operation ids
POST /api/operations/{operation_id}/cancel
```

---

## Still stuck? Get the actual error

The API returns Spark's real stderr on failure, but it's often truncated in the UI.
For the full picture:

```bash
docker compose logs --tail=200 backend
```

Run your failing query/upload again, then re-run that command — the `spark-submit`
invocation and its full output will be there. That output is what to share if you want
help diagnosing further; "it doesn't work" can't be narrowed down, but a stack trace can.

---

## A note on scope

Some features need configuration before they do anything, and will look "broken"
otherwise — this is by design, not a bug:

| Feature | Needs |
|---|---|
| Genie | `ATLASFLOW_ANTHROPIC_API_KEY` in `.env` |
| Playground | An AI Gateway route configured first (which needs a Secret with an API key) |
| SSO | OIDC or SAML env vars in `.env` |
| Billing (real charges) | Stripe keys in `.env` |
| Autoscaler | `ATLASFLOW_AUTOSCALE_ENABLED=true` + docker.sock mount |
| Git (private repos) | A Secret holding a personal access token |
