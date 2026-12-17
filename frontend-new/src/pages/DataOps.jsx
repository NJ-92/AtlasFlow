import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal, StatusPill } from "../components/ui";

export function Lakebase({ user }) {
  const [tables, setTables] = useState([]);
  const [selected, setSelected] = useState(null);
  const [rows, setRows] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [columns, setColumns] = useState([{ name: "", type: "text" }]);
  const [newRow, setNewRow] = useState({});
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";

  const load = async () => setTables(await api("/api/lakebase/tables"));
  useEffect(() => { load(); }, []);
  const open = async (t) => { setSelected(t); setNewRow({}); setRows(await api(`/api/lakebase/tables/${t.id}/rows`)); };
  const createTable = async () => {
    if (!newName || columns.some((c) => !c.name)) { setErr("Name the table and every column."); return; }
    try {
      await api("/api/lakebase/tables", { method: "POST", body: JSON.stringify({ name: newName, columns, description: "" }) });
      setShowNew(false); setNewName(""); setColumns([{ name: "", type: "text" }]); load();
    } catch (e) { setErr(e.message); }
  };
  const insertRow = async () => {
    try { await api(`/api/lakebase/tables/${selected.id}/rows`, { method: "POST", body: JSON.stringify({ values: newRow }) }); setNewRow({}); open(selected); }
    catch (e) { setErr(e.message); }
  };
  const deleteRow = async (id) => { await api(`/api/lakebase/tables/${selected.id}/rows/${id}`, { method: "DELETE" }); open(selected); };
  const deleteTable = async (t) => {
    if (!confirm(`Drop Lakebase table "${t.name}"? This deletes the real Postgres table and can't be undone.`)) return;
    await api(`/api/lakebase/tables/${t.id}`, { method: "DELETE" });
    load();
  };
  const sync = async (t) => { await api(`/api/lakebase/tables/${t.id}/sync`, { method: "POST" }); load(); };

  if (!selected) {
    return (
      <div>
        <PageHeader title="Lakebase" description="Real Postgres-backed tables with row-level insert/delete, distinct from the batch/analytical Delta tables in the Catalog. 'Sync to Delta' is periodic full-refresh, not real-time CDC."
          actions={canEdit && <button className="btn btn-primary" onClick={() => setShowNew(true)}>New table</button>} />
        <Alert>{err}</Alert>
        {tables.length === 0 ? <Empty title="No Lakebase tables yet" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Rows</th><th>Synced to</th><th /></tr></thead>
              <tbody>
                {tables.map((t) => (
                  <tr key={t.id}>
                    <td style={{ cursor: "pointer" }} onClick={() => open(t)}><a>{t.name}</a></td>
                    <td className="dim mono-cell">{t.row_count}</td>
                    <td className="dim mono-cell">{t.synced_table_name || "—"}</td>
                    <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      {canEdit && <button className="btn btn-sm" onClick={() => sync(t)}>Sync to Delta</button>}
                      {user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => deleteTable(t)}>Delete</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {showNew && (
          <Modal title="New Lakebase table" onClose={() => setShowNew(false)}
            footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={createTable}>Create</button></>}>
            <div className="field"><label>Name</label><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} /></div>
            <div className="section-title" style={{ marginTop: 0 }}>Columns (id primary key added automatically)</div>
            {columns.map((c, i) => (
              <div className="form-row" key={i}>
                <input className="input" placeholder="column name" value={c.name} onChange={(e) => setColumns(columns.map((x, xi) => (xi === i ? { ...x, name: e.target.value } : x)))} />
                <select className="select" value={c.type} onChange={(e) => setColumns(columns.map((x, xi) => (xi === i ? { ...x, type: e.target.value } : x)))}>
                  {["text", "integer", "bigint", "boolean", "double precision", "timestamp", "date", "numeric"].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            ))}
            <button className="btn" onClick={() => setColumns([...columns, { name: "", type: "text" }])}>+ Add column</button>
            <Alert>{err}</Alert>
          </Modal>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="breadcrumb" style={{ marginBottom: 14 }}>
        <span className="crumb" onClick={() => setSelected(null)}>Lakebase</span><span className="sep">/</span><span className="crumb current">{selected.name}</span>
      </div>
      {canEdit && (
        <div className="form-row">
          {selected.columns.map((c) => (
            <input key={c.name} className="input" placeholder={`${c.name} (${c.type})`} value={newRow[c.name] || ""} onChange={(e) => setNewRow({ ...newRow, [c.name]: e.target.value })} />
          ))}
          <button className="btn btn-primary" onClick={insertRow}>Insert row</button>
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>id</th>{selected.columns.map((c) => <th key={c.name}>{c.name}</th>)}<th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="mono-cell">{r.id}</td>
                {selected.columns.map((c) => <td key={c.name} className="mono-cell">{String(r[c.name] ?? "")}</td>)}
                <td>{canEdit && <button className="btn btn-sm btn-danger" onClick={() => deleteRow(r.id)}>Delete</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <Empty title="No rows yet" />}
    </div>
  );
}

export function Sharing({ user }) {
  const [shares, setShares] = useState([]);
  const [selected, setSelected] = useState(null);
  const [tables, setTables] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [addTableName, setAddTableName] = useState("");
  const [newRecipientName, setNewRecipientName] = useState("");
  const [profileModal, setProfileModal] = useState(null);
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";

  const load = async () => setShares(await api("/api/sharing/shares"));
  useEffect(() => { load(); }, []);
  const open = async (s) => { setSelected(s); setTables(await api(`/api/sharing/shares/${s.id}/tables`)); setRecipients(await api(`/api/sharing/shares/${s.id}/recipients`)); };
  const createShare = async () => {
    if (!newName) return;
    try { await api("/api/sharing/shares", { method: "POST", body: JSON.stringify({ name: newName }) }); setShowNew(false); setNewName(""); load(); }
    catch (e) { setErr(e.message); }
  };
  const addTable = async () => {
    if (!addTableName) return;
    try { await api(`/api/sharing/shares/${selected.id}/tables`, { method: "POST", body: JSON.stringify({ table_name: addTableName }) }); setAddTableName(""); open(selected); }
    catch (e) { setErr(e.message); }
  };
  const addRecipient = async () => {
    if (!newRecipientName) return;
    const r = await api(`/api/sharing/shares/${selected.id}/recipients`, { method: "POST", body: JSON.stringify({ name: newRecipientName }) });
    setNewRecipientName(""); open(selected);
    const profile = { shareCredentialsVersion: 1, endpoint: `${window.location.origin}/delta-sharing`, bearerToken: r.bearer_token };
    setProfileModal({ name: r.name, profile });
  };
  const deleteShare = async (s) => {
    if (!confirm(`Delete share "${s.name}"? Recipients will lose access immediately.`)) return;
    await api(`/api/sharing/shares/${s.id}`, { method: "DELETE" });
    load();
  };
  const removeTable = async (shareTableId) => { await api(`/api/sharing/shares/tables/${shareTableId}`, { method: "DELETE" }); open(selected); };
  const removeRecipient = async (recipientId) => { await api(`/api/sharing/shares/recipients/${recipientId}`, { method: "DELETE" }); open(selected); };
  const regenerateProfile = async (r) => {
    const profile = await api(`/api/sharing/shares/${selected.id}/recipients/${r.id}/profile`);
    setProfileModal({ name: r.name, profile });
  };

  if (!selected) {
    return (
      <div>
        <PageHeader title="Delta Sharing" description="Implements the real Delta Sharing protocol — recipients read with the standard delta-sharing client, not just AtlasFlow."
          actions={canEdit && <button className="btn btn-primary" onClick={() => setShowNew(true)}>New share</button>} />
        <Alert>{err}</Alert>
        {shares.length === 0 ? <Empty title="No shares yet" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Tables</th><th>Recipients</th><th /></tr></thead>
              <tbody>
                {shares.map((s) => (
                  <tr key={s.id}>
                    <td style={{ color: "var(--primary)", cursor: "pointer" }} onClick={() => open(s)}>{s.name}</td>
                    <td className="dim">{s.table_count}</td>
                    <td className="dim">{s.recipient_count}</td>
                    <td>{user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => deleteShare(s)}>Delete</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {showNew && (
          <Modal title="New share" onClose={() => setShowNew(false)} width={340}
            footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={createShare}>Create</button></>}>
            <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
          </Modal>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="breadcrumb" style={{ marginBottom: 14 }}>
        <span className="crumb" onClick={() => setSelected(null)}>Delta Sharing</span><span className="sep">/</span><span className="crumb current">{selected.name}</span>
      </div>
      <div className="section-title" style={{ marginTop: 0 }}>Tables in this share</div>
      {canEdit && (
        <div className="form-row">
          <input className="input" placeholder="catalog table name" value={addTableName} onChange={(e) => setAddTableName(e.target.value)} />
          <button className="btn btn-primary" onClick={addTable}>Add table</button>
        </div>
      )}
      <Alert>{err}</Alert>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Shared as</th><th /></tr></thead>
          <tbody>{tables.map((t) => (
            <tr key={t.id}><td>{t.shared_name}</td>
              <td>{canEdit && <button className="btn btn-sm btn-danger" onClick={() => removeTable(t.id)}>Remove</button>}</td></tr>
          ))}</tbody>
        </table>
      </div>
      {tables.length === 0 && <Empty title="No tables added yet" />}
      <div className="section-title">Recipients</div>
      {canEdit && (
        <div className="form-row">
          <input className="input" placeholder="recipient name" value={newRecipientName} onChange={(e) => setNewRecipientName(e.target.value)} />
          <button className="btn btn-primary" onClick={addRecipient}>Add recipient</button>
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th /></tr></thead>
          <tbody>{recipients.map((r) => (
            <tr key={r.id}><td>{r.name}</td>
              <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                {canEdit && <button className="btn btn-sm" onClick={() => regenerateProfile(r)}>Get profile</button>}
                {canEdit && <button className="btn btn-sm btn-danger" onClick={() => removeRecipient(r.id)}>Remove</button>}
              </td></tr>
          ))}</tbody>
        </table>
      </div>
      {recipients.length === 0 && <Empty title="No recipients yet" />}
      {profileModal && (
        <Modal title={`Profile for "${profileModal.name}"`} onClose={() => setProfileModal(null)} width={480}
          footer={<button className="btn" onClick={() => setProfileModal(null)}>Close</button>}>
          <p className="dim" style={{ marginTop: 0 }}>Save this as a <code>.share</code> file and hand it to the recipient. Used with:</p>
          <div className="code-block">{`import delta_sharing\nclient = delta_sharing.SharingClient("config.share")\ndf = delta_sharing.load_as_pandas("config.share#${selected.name}.default.TABLE_NAME")`}</div>
          <p className="dim">Profile file contents (regenerating invalidates the previous token):</p>
          <div className="code-block">{JSON.stringify(profileModal.profile, null, 2)}</div>
        </Modal>
      )}
    </div>
  );
}