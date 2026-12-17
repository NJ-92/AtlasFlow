import { useState, useEffect } from "react";
import { api, apiUpload, newOperationId, cancelOperation } from "../lib/api";
import { PageHeader, Tabs, Alert, Empty, Modal, ResultTable, StatusPill } from "../components/ui";

export default function Catalog({ user }) {
  const [tables, setTables] = useState([]);
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState("overview");
  const [showUpload, setShowUpload] = useState(false);
  const [showRegister, setShowRegister] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [err, setErr] = useState("");

  const load = async () => {
    try {
      setTables(await api("/api/tables"));
    } catch (e) {
      setErr(e.message);
    }
  };
  useEffect(() => { load(); }, []);

  const canEdit = user?.role !== "viewer";

  if (selected) {
    return (
      <TableDetail
        table={selected}
        tab={tab}
        setTab={setTab}
        user={user}
        onBack={() => { setSelected(null); load(); }}
        onDeleted={() => { setSelected(null); load(); }}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Catalog"
        description="Tables registered in AtlasFlow. Upload a file or register one a job already wrote, then query it by name from the SQL editor."
        actions={canEdit && (
          <div style={{ position: "relative" }}>
            <button className="btn btn-primary" onClick={() => setShowCreateMenu(!showCreateMenu)}>Create table ▾</button>
            {showCreateMenu && (
              <div className="panel" style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", zIndex: 10, minWidth: 180 }}>
                <button className="btn" style={{ width: "100%", border: "none", justifyContent: "flex-start" }}
                  onClick={() => { setShowCreateMenu(false); setShowUpload(true); }}>Upload a file</button>
                <button className="btn" style={{ width: "100%", border: "none", justifyContent: "flex-start" }}
                  onClick={() => { setShowCreateMenu(false); setShowRegister(true); }}>Register existing path</button>
              </div>
            )}
          </div>
        )}
      />

      <Alert>{err}</Alert>

      {tables.length === 0 ? (
        <Empty title="No tables yet">Upload a CSV, JSON, or Parquet file to create your first table.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Name</th><th>Rows</th><th>Columns</th><th>Visibility</th><th>Source</th></tr>
            </thead>
            <tbody>
              {tables.map((t) => (
                <tr key={t.id} style={{ cursor: "pointer" }} onClick={() => { setSelected(t); setTab("overview"); }}>
                  <td>
                    <a>{t.name}</a>
                    {t.is_feature_table && <span className="pill pill-neutral" style={{ marginLeft: 7 }}>feature</span>}
                  </td>
                  <td className="mono-cell">{t.row_count ?? "—"}</td>
                  <td className="mono-cell">{t.columns?.length ?? 0}</td>
                  <td>{t.visibility === "restricted" ? <StatusPill status="warning" /> : <span className="dim">public</span>}</td>
                  <td className="dim">{t.origin}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showUpload && <UploadModal onClose={() => setShowUpload(false)} onDone={() => { setShowUpload(false); load(); }} />}
      {showRegister && <RegisterModal onClose={() => setShowRegister(false)} onDone={() => { setShowRegister(false); load(); }} />}
    </div>
  );
}

function RegisterModal({ onClose, onDone }) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name || !path) { setErr("Name and storage path are required."); return; }
    setBusy(true); setErr("");
    try {
      await api("/api/tables/register", { method: "POST", body: JSON.stringify({ name, path, description, visibility }) });
      onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal title="Register an existing Delta table" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? "Registering…" : "Register"}</button></>}>
      <p className="dim" style={{ marginTop: 0, fontSize: 12.5 }}>For a Delta table a Spark job already wrote (e.g. from a pipeline), without re-uploading the data.</p>
      <div className="field"><label>Table name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="field"><label>Storage path</label><input className="input" value={path} onChange={(e) => setPath(e.target.value)} placeholder="/data/tables/my_table" /></div>
      <div className="field"><label>Description (optional)</label><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div className="field">
        <label>Visibility</label>
        <select className="select" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
          <option value="public">Public</option><option value="restricted">Restricted</option>
        </select>
      </div>
      <Alert>{err}</Alert>
    </Modal>
  );
}

function UploadModal({ onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [name, setName] = useState("");
  const [format, setFormat] = useState("csv");
  const [visibility, setVisibility] = useState("public");
  const [busy, setBusy] = useState(false);
  const [opId, setOpId] = useState(null);
  const [err, setErr] = useState("");

  const submit = async () => {
    if (!file || !name) { setErr("Pick a file and give the table a name."); return; }
    const operation_id = newOperationId("upload");
    setOpId(operation_id);
    setBusy(true);
    setErr("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", name);
      fd.append("file_format", format);
      fd.append("visibility", visibility);
      fd.append("operation_id", operation_id);
      await apiUpload("/api/tables/upload", fd);
      onDone();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
      setOpId(null);
    }
  };

  return (
    <Modal title="Create table from a file" onClose={onClose}
      footer={
        <>
          {busy && opId && <button className="btn btn-danger" onClick={() => cancelOperation(opId)}>Stop</button>}
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={submit} disabled={busy}>{busy ? "Creating…" : "Create table"}</button>
        </>
      }>
      <div className="field">
        <label>File</label>
        <input type="file" className="input" onChange={(e) => setFile(e.target.files[0])} />
      </div>
      <div className="field">
        <label>Table name</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="sales_2026" />
      </div>
      <div className="form-row">
        <div className="field" style={{ flex: 1 }}>
          <label>Format</label>
          <select className="select" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="csv">CSV</option><option value="json">JSON</option><option value="parquet">Parquet</option>
          </select>
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>Visibility</label>
          <select className="select" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
            <option value="public">Public</option><option value="restricted">Restricted</option>
          </select>
        </div>
      </div>
      {busy && <p className="dim" style={{ fontSize: 12.5 }}>Large files run on the Spark cluster and can take a while. You can stop it at any point.</p>}
      <Alert>{err}</Alert>
    </Modal>
  );
}

function TableDetail({ table, tab, setTab, user, onBack, onDeleted }) {
  const [sample, setSample] = useState(null);
  const [lineage, setLineage] = useState(null);
  const [err, setErr] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (tab === "sample" && !sample) {
      api("/api/sql/query", { method: "POST", body: JSON.stringify({ sql: `SELECT * FROM ${table.name} LIMIT 50`, limit: 50 }) })
        .then(setSample).catch((e) => setErr(e.message));
    }
    if (tab === "lineage" && !lineage) {
      api(`/api/tables/${table.id}/lineage`).then(setLineage).catch((e) => setErr(e.message));
    }
  }, [tab]);

  const remove = async () => {
    await api(`/api/tables/${table.id}`, { method: "DELETE" });
    onDeleted();
  };

  return (
    <div>
      <div className="breadcrumb" style={{ marginBottom: 12 }}>
        <span className="crumb" onClick={onBack}>Catalog</span>
        <span className="sep">/</span>
        <span className="crumb current">{table.name}</span>
      </div>

      <PageHeader title={table.name} description={table.description}
        actions={user?.role === "admin" && <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>Delete table</button>} />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "sample", label: "Sample data" },
          { id: "lineage", label: "Lineage" },
          ...(user?.role !== "viewer" ? [{ id: "access", label: "Access" }] : []),
          ...(user?.role === "admin" ? [{ id: "security", label: "Security" }] : []),
        ]}
      />

      {confirmDelete && (
        <Modal title={`Delete "${table.name}"?`} onClose={() => setConfirmDelete(false)}
          footer={<><button className="btn" onClick={() => setConfirmDelete(false)}>Cancel</button><button className="btn btn-danger" onClick={remove}>Delete permanently</button></>}>
          <p className="dim" style={{ marginTop: 0 }}>This removes the catalog entry. The underlying Delta files at <code>{table.path}</code> are not deleted.</p>
        </Modal>
      )}

      <Alert>{err}</Alert>

      {tab === "overview" && (
        <>
          <div className="grid-stats" style={{ marginBottom: 18 }}>
            <div className="stat"><div className="stat-value">{table.row_count ?? "—"}</div><div className="stat-label">Rows</div></div>
            <div className="stat"><div className="stat-value">{table.columns?.length ?? 0}</div><div className="stat-label">Columns</div></div>
            <div className="stat"><div className="stat-value" style={{ fontSize: 15 }}>{table.visibility}</div><div className="stat-label">Visibility</div></div>
            <div className="stat"><div className="stat-value" style={{ fontSize: 15 }}>{table.origin}</div><div className="stat-label">Created by</div></div>
          </div>
          <div className="section-title">Schema</div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Column</th><th>Type</th></tr></thead>
              <tbody>
                {(table.columns || []).map((c) => (
                  <tr key={c.name}><td className="mono-cell">{c.name}</td><td className="dim mono-cell">{c.type}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="section-title">Storage path</div>
          <div className="code-block">{table.path}</div>
        </>
      )}

      {tab === "sample" && (sample ? <ResultTable columns={sample.columns} rows={sample.rows} /> : <p className="dim">Loading sample…</p>)}

      {tab === "lineage" && (lineage ? (
        <div className="panel panel-pad">
          <p className="dim" style={{ marginTop: 0 }}>Origin: <code>{lineage.origin}</code></p>
          <div className="section-title">Derived from</div>
          {lineage.upstream.length === 0 ? <p className="dim">Nothing recorded.</p> :
            lineage.upstream.map((u) => <div key={u.id} className="mono">← {u.name}</div>)}
          <div className="section-title">Used by</div>
          {lineage.downstream.length === 0 ? <p className="dim">Nothing recorded.</p> :
            lineage.downstream.map((d) => <div key={d.id} className="mono">→ {d.name}</div>)}
        </div>
      ) : <p className="dim">Loading lineage…</p>)}

      {tab === "access" && <AccessTab table={table} canAdmin={user?.role === "admin"} />}

      {tab === "security" && <SecurityTab table={table} />}
    </div>
  );
}

function AccessTab({ table, canAdmin }) {
  const [visibility, setVisibility] = useState(table.visibility);
  const [grants, setGrants] = useState([]);
  const [username, setUsername] = useState("");
  const [err, setErr] = useState("");

  const loadGrants = async () => setGrants(await api(`/api/tables/${table.id}/grants`));
  useEffect(() => { loadGrants().catch((e) => setErr(e.message)); }, []);

  const changeVisibility = async (v) => {
    try {
      await api(`/api/tables/${table.id}/visibility?visibility=${v}`, { method: "POST" });
      setVisibility(v);
    } catch (e) { setErr(e.message); }
  };
  const grant = async () => {
    if (!username) return;
    try { await api(`/api/tables/${table.id}/grants`, { method: "POST", body: JSON.stringify({ username }) }); setUsername(""); loadGrants(); }
    catch (e) { setErr(e.message); }
  };
  const revoke = async (grantId) => { await api(`/api/tables/grants/${grantId}`, { method: "DELETE" }); loadGrants(); };

  return (
    <div className="panel panel-pad">
      <div className="field">
        <label>Visibility</label>
        <select className="select" style={{ width: 220 }} value={visibility} disabled={!canAdmin} onChange={(e) => changeVisibility(e.target.value)}>
          <option value="public">Public — any viewer+ can read</option>
          <option value="restricted">Restricted — owner, admins, and grants only</option>
        </select>
      </div>
      <Alert>{err}</Alert>
      {visibility === "restricted" && (
        <>
          <div className="section-title">Grant access to a user</div>
          <div className="form-row">
            <input className="input" placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            <button className="btn btn-primary" onClick={grant}>Grant</button>
          </div>
          {grants.length === 0 ? <p className="dim">No individual grants yet — only the owner and admins can read this table.</p> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>User</th><th /></tr></thead>
                <tbody>{grants.map((g) => <tr key={g.id}><td>{g.username}</td><td><button className="btn btn-sm btn-danger" onClick={() => revoke(g.id)}>Revoke</button></td></tr>)}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SecurityTab({ table }) {
  const [sec, setSec] = useState(null);
  const [role, setRole] = useState("viewer");
  const [filter, setFilter] = useState("");
  const [col, setCol] = useState("");
  const [unmask, setUnmask] = useState("admin");
  const [err, setErr] = useState("");

  const load = async () => setSec(await api(`/api/tables/${table.id}/security`));
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  const saveFilter = async () => {
    await api(`/api/tables/${table.id}/row-filter`, { method: "POST", body: JSON.stringify({ role, filter_expr: filter }) });
    setFilter(""); load();
  };
  const addMask = async () => {
    if (!col) return;
    await api(`/api/tables/${table.id}/column-mask`, { method: "POST", body: JSON.stringify({ column: col, unmask_role: unmask }) });
    setCol(""); load();
  };

  return (
    <div className="panel panel-pad">
      <p className="dim" style={{ marginTop: 0 }}>
        Filters and masks are applied by rewriting the query server-side, so they hold wherever the table is read.
      </p>
      <Alert>{err}</Alert>

      <div className="section-title">Row filters</div>
      <div className="form-row">
        <div className="field" style={{ width: 120 }}>
          <label>Role</label>
          <select className="select" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="viewer">viewer</option><option value="editor">editor</option><option value="admin">admin</option>
          </select>
        </div>
        <div className="field" style={{ flex: 1, minWidth: 220 }}>
          <label>Condition</label>
          <input className="input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="region = 'EMEA'" />
        </div>
        <button className="btn btn-primary" onClick={saveFilter}>Apply</button>
      </div>
      {sec && Object.entries(sec.row_filters).map(([r, expr]) => (
        <div key={r} className="mono" style={{ fontSize: 12.5, marginBottom: 5 }}>
          {r}: {expr}{" "}
          <button className="btn btn-sm btn-danger" onClick={async () => {
            await api(`/api/tables/${table.id}/row-filter`, { method: "POST", body: JSON.stringify({ role: r, filter_expr: null }) });
            load();
          }}>Remove</button>
        </div>
      ))}

      <div className="section-title">Column masks</div>
      <div className="form-row">
        <div className="field" style={{ flex: 1, minWidth: 180 }}>
          <label>Column</label>
          <input className="input" value={col} onChange={(e) => setCol(e.target.value)} placeholder="email" />
        </div>
        <div className="field" style={{ width: 150 }}>
          <label>Visible from</label>
          <select className="select" value={unmask} onChange={(e) => setUnmask(e.target.value)}>
            <option value="viewer">viewer</option><option value="editor">editor</option><option value="admin">admin</option>
          </select>
        </div>
        <button className="btn btn-primary" onClick={addMask}>Add mask</button>
      </div>
      {sec && sec.masked_columns.map((m) => (
        <div key={m.column} className="mono" style={{ fontSize: 12.5, marginBottom: 5 }}>
          {m.column} — visible from {m.unmask_role}{" "}
          <button className="btn btn-sm btn-danger" onClick={async () => {
            await api(`/api/tables/${table.id}/column-mask/remove`, { method: "POST", body: JSON.stringify({ column: m.column }) });
            load();
          }}>Remove</button>
        </div>
      ))}
    </div>
  );
}
