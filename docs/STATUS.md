# Project status (2026-12-03)

GTM plan Phase 0 status:

| Phase 0 item | Status |
|---|---|
| Remove MinIO / AGPL | Done |
| License audit + NOTICE | Done (`LICENSES/THIRD_PARTY_NOTICES.md`, `NOTICE`, `LICENSE`) |
| Test suite + CI | Done (81 pytest tests, `scripts/e2e_smoke.py`, `.github/workflows/ci.yml`) |
| Run it end to end for real | Done: full `docker compose up`, 58/58 smoke checks, all UI pages |
| Decide hosting model | Done: one stack per customer (`docs/HOSTING_MODEL.md`) |
| ToS, Privacy Policy, DPA templates | Drafted in `docs/legal/`; **need lawyer review** |

Also built: Business-edition license keys and feature gating (`backend/app/ee/`).

## Not verified here
- SSO against a live IdP (Okta/Entra), Stripe live mode, Genie/AI Gateway with real API
  keys, MySQL/Postgres JDBC ingestion against an external database, the autoscaler
  (needs the Docker socket), Windows/macOS Docker Desktop.
- No load testing or HA. See `docs/HOSTING_MODEL.md` "What not to promise yet".

## Suggested next steps
1. Push to a GitHub repo so CI runs; fix anything the hosted runner finds.
2. Lawyer review of `docs/legal/*` and `backend/app/ee/LICENSE`; fill in the legal entity.
3. Design-partner pilots (5-10), using `scripts/e2e_smoke.py` as the install check.
4. Launch copy: landing page, HN/Product Hunt post, cleaned-up feature audit.
5. Hardening backlog: run containers as non-root, Alembic migrations (currently
   `create_all`, so schema changes to existing tables need manual SQL), HA Postgres.
