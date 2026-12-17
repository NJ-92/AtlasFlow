import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal, StatusPill } from "../components/ui";

export default function Pipelines({ user }) {
  const [pipelines, setPipelines] = useState([]);
  const [selected, setSelected] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [tables, setTables] = useState([{ table_name: "", sql: "" }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";

  const load = async () => setPipelines(await api("/api/pipelines"));
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (!newName || tables.some((t) => !t.table_name || !t.sql)) { setErr("Name the pipeline and fill in every declared table."); return; }
    try {
      await api("/api/pipelines", { method: "POST", body: JSON.stringify({ name: newName, tables }) });
      setShowNew(false); setNewName(""); setTables([{ table_name: "", sql: "" }]); load();
    } catch (e) { setErr(e.message); }
  };
  const run = async (p) => { setBusy(true); try { setSelected(await api(`/api/pipelines/${p.id}/run`, { method: "POST" })); load(); } finally { setBusy(false); } };
  const togglePause = async (p) => { await api(`/api/pipelines/${p.id}/pause`, { method: "POST" }); load(); };
  const remove = async (p) => { await api(`/api/pipelines/${p.id}`, { method: "DELETE" }); setSelected(null); load(); };

  if (!selected) {
    return (
      <div>
        <PageHeader title="Pipelines" description="Declare tables as name + SQL only. Reference another declared table by name and execution order is inferred automatically."
          actions={canEdit && <button className="btn btn-primary" onClick={() => setShowNew(true)}>New pipeline</button>} />
        <Alert>{err}</Alert>
        {pipelines.length === 0 ? <Empty title="No pipelines yet" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Tables</th><th>Status</th><th /></tr></thead>
              <tbody>
                {pipelines.map((p) => (
                  <tr key={p.id}>
                    <td style={{ cursor: "pointer" }} onClick={() => setSelected(p)}><a>{p.name}{p.is_paused && " (paused)"}</a></td>
                    <td className="dim">{p.tables.length}</td>
                    <td><StatusPill status={p.last_run_status} /></td>
                    <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      {canEdit && <button className="btn btn-sm" onClick={() => run(p)} disabled={busy}>Run</button>}
                      {canEdit && <button className="btn btn-sm" onClick={() => togglePause(p)}>{p.is_paused ? "Resume" : "Pause"}</button>}
                      {user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => remove(p)}>Delete</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {showNew && (
          <Modal title="New pipeline" onClose={() => setShowNew(false)} width={640}
            footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={create}>Create</button></>}>
            <div className="field"><label>Name</label><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} /></div>
            <div className="section-title" style={{ marginTop: 0 }}>Declared tables</div>
            {tables.map((t, i) => (
              <div key={i} style={{ marginBottom: 12 }}>
                <input className="input" placeholder="table name" style={{ marginBottom: 6 }} value={t.table_name}
                  onChange={(e) => setTables(tables.map((x, xi) => (xi === i ? { ...x, table_name: e.target.value } : x)))} />
                <textarea className="textarea" style={{ minHeight: 70 }} placeholder="SELECT ... FROM some_other_declared_table"
                  value={t.sql} onChange={(e) => setTables(tables.map((x, xi) => (xi === i ? { ...x, sql: e.target.value } : x)))} />
              </div>
            ))}
            <button className="btn" onClick={() => setTables([...tables, { table_name: "", sql: "" }])}>+ Add declared table</button>
            <Alert>{err}</Alert>
          </Modal>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="breadcrumb" style={{ marginBottom: 14 }}>
        <span className="crumb" onClick={() => setSelected(null)}>Pipelines</span><span className="sep">/</span><span className="crumb current">{selected.name}</span>
      </div>
      <div className="section-title" style={{ marginTop: 0 }}>Declared tables — inferred execution order</div>
      {selected.tables.map((t) => (
        <div key={t.id} className="panel panel-pad" style={{ marginBottom: 8 }}>
          <div className="spread"><StatusPill status={t.last_status} /><span className="mono">{t.table_name}</span><span className="dim">{t.row_count != null ? `${t.row_count} rows` : ""}</span></div>
          {t.last_error && <div className="code-block">{t.last_error}</div>}
        </div>
      ))}
    </div>
  );
}