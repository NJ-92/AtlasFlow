"""Row filters, column masks and parameter binding: the SQL rewriting that enforces governance."""
import pytest

from conftest import uniq


def test_substitute_params_escapes_quotes():
    from app.catalog import substitute_params
    out = substitute_params("SELECT * FROM t WHERE name = :n", {"n": "x' OR '1'='1"})
    assert "x'' OR ''1''=''1" in out or "x\\' OR" in out
    assert "OR '1'='1'" not in out


def test_row_filter_and_mask_applied_for_editor(client, admin_headers, editor_headers, sales_table, fake_spark):
    tid, name = sales_table["id"], sales_table["name"]
    assert client.post(f"/api/tables/{tid}/row-filter", json={"role": "editor", "filter_expr": "region = 'public'"}, headers=admin_headers).status_code == 200
    assert client.post(f"/api/tables/{tid}/column-mask", json={"column": "ssn", "unmask_role": "admin"}, headers=admin_headers).status_code == 200

    r = client.post("/api/sql/query", json={"sql": f"SELECT * FROM {name}"}, headers=editor_headers)
    assert r.status_code == 200, r.text
    sql = fake_spark.sql[-1]
    assert "region = 'public'" in sql
    assert "CAST(NULL AS string) AS `ssn`" in sql
    assert "REPLACE(" not in sql  # Databricks-only syntax; open-source Spark rejects it
    assert "`id`" in sql and "`amount`" in sql


def test_admin_sees_unmasked(client, admin_headers, sales_table, fake_spark):
    tid, name = sales_table["id"], sales_table["name"]
    client.post(f"/api/tables/{tid}/column-mask", json={"column": "ssn", "unmask_role": "admin"}, headers=admin_headers)
    client.post("/api/sql/query", json={"sql": f"SELECT * FROM {name}"}, headers=admin_headers)
    assert "CAST(NULL" not in fake_spark.sql[-1]


def test_mask_fails_closed_without_schema():
    from app.catalog import _secured_reference, CatalogError

    class T:
        name, path, row_filters = "t", "/data/tables/t", {}
        masked_columns = [{"column": "ssn", "unmask_role": "admin"}]
        columns = []
    with pytest.raises(CatalogError):
        _secured_reference(T(), "viewer")


def test_restricted_table_needs_grant(client, admin_headers, make_user, sales_table, fake_spark):
    tid, name = sales_table["id"], sales_table["name"]
    assert client.post(f"/api/tables/{tid}/visibility?visibility=restricted", headers=admin_headers).status_code == 200
    h, username = make_user("editor")
    assert client.post("/api/sql/query", json={"sql": f"SELECT * FROM {name}"}, headers=h).status_code == 403
    assert client.post(f"/api/tables/{tid}/grants", json={"username": username}, headers=admin_headers).status_code == 200
    assert client.post("/api/sql/query", json={"sql": f"SELECT * FROM {name}"}, headers=h).status_code == 200


def test_upload_rejects_bad_name(client, admin_headers, fake_spark):
    r = client.post("/api/tables/upload", headers=admin_headers, data={"name": "bad name;drop", "file_format": "csv"},
                    files={"file": ("s.csv", b"a\n1\n")})
    assert r.status_code == 400
    assert not fake_spark.calls


def test_spark_failure_surfaces_as_400(client, admin_headers, fake_spark):
    fake_spark.fail = True
    r = client.post("/api/tables/upload", headers=admin_headers, data={"name": uniq("t"), "file_format": "csv"},
                    files={"file": ("s.csv", b"a\n1\n")})
    assert r.status_code == 400 and "simulated Spark failure" in r.text


def test_shared_table_delete_blocked(client, admin_headers, sales_table):
    s = client.post("/api/sharing/shares", json={"name": uniq("share")}, headers=admin_headers).json()
    client.post(f"/api/sharing/shares/{s['id']}/tables", json={"table_name": sales_table["name"]}, headers=admin_headers)
    assert client.delete(f"/api/tables/{sales_table['id']}", headers=admin_headers).status_code == 409
    client.delete(f"/api/sharing/shares/{s['id']}", headers=admin_headers)
    assert client.delete(f"/api/tables/{sales_table['id']}", headers=admin_headers).status_code == 200
