"""
Lets SQL (and, in principle, any generated query text) reference a table by its friendly
catalog name - `SELECT * FROM sales_data` - instead of a raw storage path. Applied before
secrets/task-value placeholder resolution, and before the query reaches Spark.

Also handles named SQL parameters - `:paramName` tokens bound to values supplied by the
caller, the same pattern Databricks notebook widgets use to parameterize a query. This is
textual substitution (not a driver-level prepared statement), since Spark SQL via
spark-submit has no bind-parameter API to hook into - values are escaped and typed
(numeric vs string) before being substituted in.
"""
import re

from sqlalchemy.orm import Session

from . import models

_PARAM_PATTERN = re.compile(r"(?<!:):([a-zA-Z_][a-zA-Z0-9_]*)")


def referenced_table_names(sql: str, db: Session) -> list:
    """Returns catalog table names that appear (as whole words) in the given SQL text -
    used to check access before a query runs, not just to resolve paths."""
    tables = db.query(models.Table).all()
    found = []
    for t in tables:
        if re.search(r"\b" + re.escape(t.name) + r"\b", sql):
            found.append(t.name)
    return found


_METRIC_PATTERN = re.compile(r"\{\{\s*metric:([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}")


def resolve_metrics(sql: str, db: Session) -> str:
    """Expands every `{{metric:name}}` token to that Metric's stored SQL expression -
    same placeholder style as `{{secret:name}}`. Applied before resolve_table_names so a
    metric's expression (which may itself reference a table name) still gets resolved.
    An unknown metric name is left untouched rather than erroring, so a typo surfaces as
    a normal SQL error from Spark rather than a confusing substitution-layer failure."""
    if "{{" not in sql:
        return sql
    names = set(_METRIC_PATTERN.findall(sql))
    if not names:
        return sql
    metrics = {m.name: m.sql_expression for m in db.query(models.Metric).filter(models.Metric.name.in_(names)).all()}
    return _METRIC_PATTERN.sub(lambda m: metrics.get(m.group(1), m.group(0)), sql)


def resolve_table_names(sql: str, db: Session, user_role: str = None) -> str:
    """Substitutes catalog table names for their storage path. When `user_role` is given,
    also applies row-level filters and column masking configured on the table (see
    Table.row_filters / Table.masked_columns) by wrapping the reference in a subquery -
    real query rewriting, not a client-side filter that a user could bypass by editing
    their own request. `user_role=None` (the default) applies no restrictions - used for
    internal/system contexts (pipelines, workflow tasks) that are already documented as
    running with the creating user's trust level; interactive endpoints (SQL tab,
    dashboards, Genie, alerts) always pass the querying user's actual role."""
    tables = db.query(models.Table).all()
    for t in tables:
        pattern = re.compile(r"\b" + re.escape(t.name) + r"\b")
        if not pattern.search(sql):
            continue
        sql = pattern.sub(_secured_reference(t, user_role), sql)
    return sql


class CatalogError(ValueError):
    """A query can't be safely resolved against the catalog (mapped to HTTP 400)."""


def _secured_reference(t, user_role: str) -> str:
    from .security import ROLE_RANK

    base = f'delta.`{t.path}`'
    if user_role is None:
        return base

    user_rank = ROLE_RANK.get(user_role, 0)

    filter_expr = (t.row_filters or {}).get(user_role)
    if filter_expr:
        base = f'(SELECT * FROM {base} WHERE {filter_expr})'

    masked = set()
    for m in (t.masked_columns or []):
        required_rank = ROLE_RANK.get(m.get("unmask_role", "admin"), 2)
        if user_rank < required_rank:
            masked.add(m["column"])
    if masked:
        # Open-source Spark SQL has no `SELECT * REPLACE(...)` (that is Databricks-only
        # syntax), so build an explicit projection from the catalog's column list.
        # Fails closed: if the column list is unknown, the query is refused rather than
        # risking an unmasked column. Columns added to the table after it was registered
        # are left out of the projection (hidden, never leaked) until it is re-registered.
        cols = [c for c in (t.columns or []) if c.get("name")]
        if not cols:
            raise CatalogError(
                f"Table '{t.name}' has masked columns but no recorded schema; re-register it before querying"
            )
        proj = []
        for c in cols:
            name = c["name"].replace("`", "``")
            if c["name"] in masked:
                proj.append(f'CAST(NULL AS {c.get("type") or "string"}) AS `{name}`')
            else:
                proj.append(f'`{name}`')
        base = f'(SELECT {", ".join(proj)} FROM {base})'

    if filter_expr or masked:
        return f'{base} AS `{t.name}`'
    return base


def detect_params(sql: str) -> list:
    """Returns the distinct :paramName tokens referenced in the SQL, in first-seen order -
    used by the UI to auto-render an input box per parameter, the way Databricks
    auto-creates a widget for each :param used in a query."""
    seen = []
    for name in _PARAM_PATTERN.findall(sql):
        if name not in seen:
            seen.append(name)
    return seen


def _sql_literal(value: str) -> str:
    """Renders a parameter value as a SQL literal: unquoted if it parses as a number,
    otherwise a single-quoted, escaped string."""
    try:
        float(value)
        return value
    except (TypeError, ValueError):
        escaped = str(value).replace("'", "''")
        return f"'{escaped}'"


def substitute_params(sql: str, params: dict) -> str:
    if not params:
        return sql

    def _sub(match):
        name = match.group(1)
        if name in params:
            return _sql_literal(params[name])
        return match.group(0)  # leave unrecognized :tokens untouched

    return _PARAM_PATTERN.sub(_sub, sql)
