# Changelog

## 0.9.1 (2026-12-17): CI fix

### Fixed (found by the first GitHub Actions run)
- Spark jobs, SQL queries, uploads and the Thrift server no longer download Delta Lake
  and the PostgreSQL JDBC driver from Maven at run time. Those jars are now fetched once
  at image build time, checked against Maven's SHA-1, and baked into the Spark jars
  directory (`backend/fetch_jars.py`, `spark/fetch_jars.py`). Runtime resolution through
  the shared Ivy cache failed on a fresh machine with `UNRESOLVED DEPENDENCIES`.
- `/api/diagnostics` reports `delta_jars_present`; Maven reachability is now informational
  (only MySQL ingestion needs it).
- CI waits for both Spark workers before the smoke test and uses the Node 24 versions of
  the GitHub actions.
- Removed the pre-EE copies of the Business modules and the legacy `frontend/` folder
  left over from the repository's initial commit.

## 0.9.0 (2026-12-03): "Make it sellable" (GTM Phase 0)

First release verified by actually running the full stack end to end
(`scripts/e2e_smoke.py`: 58/58 checks; all 28 UI pages rendered in a browser).

### Licensing and editions
- Removed MinIO (AGPLv3, upstream archived). MLflow artifacts are served by the MLflow
  server from the `mlflow-data` volume; Volumes are stored on the `lake-data` volume.
- Project licensed Apache-2.0 (`LICENSE`, `NOTICE`); Business features moved to
  `backend/app/ee/` under the AtlasFlow Commercial License.
- Offline Ed25519 license keys, Admin > License page, HTTP 402 for unlicensed Business
  features (SSO, SCIM, autoscaler, AI Gateway, scoped tokens). 14-day grace after expiry;
  seat overage warns, never locks out.
- Full third-party license audit (`LICENSES/THIRD_PARTY_NOTICES.md`). The MySQL JDBC driver
  (GPLv2+FOSS exception) is no longer baked into the image.
- UI fonts bundled instead of loaded from Google Fonts (no third-party requests).

### Fixed (found by the first real end-to-end run)
- Spark could not start: `bitnami/spark` images were removed from Docker Hub. New
  `spark/` image built on the official Apache Spark 3.5.7 distribution, Java 17, Python 3.11.
- SQL queries and uploads hung forever: the Thrift server claimed every Spark core. Each
  app is now capped (`ATLASFLOW_SPARK_JOB_MAX_CORES`, `THRIFT_MAX_CORES`).
- Backend crashed on a fresh build (unpinned `bcrypt` incompatible with passlib).
- SAML import error (`lxml`/`xmlsec` libxml2 mismatch).
- Table upload and several list endpoints returned 500 (datetime response models).
- Column masking never worked (used Databricks-only `SELECT * REPLACE`); now an explicit
  projection that fails closed.
- Deleting a workflow with runs, or a table with grants, returned 500; deleting a shared
  table now returns 409 instead of silently breaking recipients.
- Workflows with dependency cycles were accepted and hung; now rejected (also unknown
  deps, unknown task types, invalid cron).
- Frontend returned 502 after a backend restart (nginx cached the old IP).
- Volume downloads pointed at an internal MinIO URL the browser couldn't reach.
- Autoscaled workers were created without the data volume mounted.

### Security
- Python/shell/notebook tasks run as an unprivileged child process without platform
  credentials (previously an editor could read the JWT secret and mint an admin token).
- Volume paths are confined to their volume (traversal and symlink escapes rejected).
- Per-client login rate limiting behind nginx; constant-time SCIM token check.

### Engineering
- 81 pytest tests (`backend/tests`), GitHub Actions CI (unit, frontend build, full-stack
  e2e), `Makefile`, pinned transitive Python dependencies (`backend/constraints.txt`).
- Legacy single-file UI (`frontend/`) removed; `frontend-new/` is the UI.
