# Hosting Model

**Decision (2026-12-03): AtlasFlow is single-tenant. The Managed tier runs one complete,
isolated stack per customer.** Sales and marketing must not promise anything this page
says AtlasFlow does not do.

## Why one stack per customer

AtlasFlow's architecture is single-tenant by design:

- One PostgreSQL metadata database and one `lake-data` volume hold every user's tables,
  volumes, secrets and audit log. There is no tenant id on any row.
- One shared Spark standalone cluster runs every job. Jobs share executors' hosts and the
  filesystem; isolation between users is RBAC plus row/column security, not separate compute.
- User Python/shell tasks are isolated from platform credentials (separate process,
  unprivileged user, credentials removed from the environment) but not from each other.

That is the right isolation level *between users of one company*. It is not an acceptable
isolation level *between companies*. Real multi-tenancy (tenant-scoped data model, per-tenant
encryption keys, per-tenant compute pools, noisy-neighbour controls) is a separate, large
engineering project and is **not** on the near-term roadmap.

## Editions and where they run

| Edition | Who operates it | Where it runs | What we promise |
|---|---|---|---|
| Community | Customer | Customer's infrastructure | Nothing beyond the Apache-2.0 license. Community support. |
| Business | Customer | Customer's infrastructure (VPC, on-prem, air-gapped) | License key, email support, upgrade assistance. Data never leaves their network; the license check is offline. |
| Managed | AtlasFlow | One dedicated stack per customer, in a cloud account and region the customer chooses | Everything in Business plus operations below. |

## Managed tier: the operating model

Per customer:

- **Dedicated VM(s) or a dedicated Kubernetes namespace on a dedicated node pool**, its own
  PostgreSQL, its own `lake-data` and `mlflow-data` volumes, its own secrets
  (`ATLASFLOW_JWT_SECRET`, `ATLASFLOW_ENCRYPTION_KEY`, Postgres password), its own TLS
  certificate and hostname (`<customer>.atlasflow.example`). Nothing shared except our
  provisioning and monitoring tooling.
- **Sizing:** start at 8 vCPU / 32 GB (backend + 2 workers) and scale workers vertically;
  `docker compose up --scale` or the autoscaler for burst on the same host.
- **Backups:** nightly `pg_dump` of the metadata database and a snapshot of the data volumes,
  kept 30 days, restore tested monthly. State the RPO (24h) and RTO (8h) in the contract.
- **Monitoring:** `/api/health` and `/api/diagnostics` polled every minute; alerts on failed
  checks, disk > 80%, and Spark workers alive < expected.
- **Upgrades:** scheduled maintenance window, announced 7 days ahead; run `scripts/e2e_smoke.py`
  against the customer's stack after every upgrade.
- **Access:** our operators reach customer stacks only through audited break-glass access;
  every login is in the AtlasFlow audit log.

## What not to promise yet

- No uptime SLA above 99.5% (single-node stack, no HA PostgreSQL, no load or chaos testing yet).
- No SOC 2 / ISO 27001 / HIPAA / FedRAMP. No BAA.
- No elastic "serverless" compute. Capacity is the stack's hosts.
- No cross-customer features (shared catalogs, marketplace). Delta Sharing to a named
  recipient is supported.

## When to revisit

Revisit this decision when either (a) more than ~50 Managed customers make per-stack
operations the dominant cost, or (b) a deal requires a price point that one stack per
customer cannot reach. Until then, per-customer stacks are the honest, safe answer.
