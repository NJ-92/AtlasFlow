import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal, ResultTable, BarChart } from "../components/ui";

export default function Dashboards({ user }) {
  const [dashboards, setDashboards] = useState([]);
  const [selected, setSelected] = useState(null);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [tiles, setTiles] = useState([{ title: "", sql: "" }]);
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";

  const load = async () => setDashboards(await api("/api/dashboards"));
  useEffect(() => { load(); }, []);
  const view = async (d) => {
    setSelected(d); setResults(null); setBusy(true);
    try { setResults(await api(`/api/dashboards/${d.id}/refresh`, { method: "POST" })); } finally { setBusy(false); }
  };
  const remove = async (d) => {
    if (!confirm(`Delete dashboard "${d.name}"?`)) return;
    await api(`/api/dashboards/${d.id}`, { method: "DELETE" });
    if (selected?.id === d.id) { setSelected(null); setResults(null); }
    load();
  };
  const create = async () => {
    if (!newName || tiles.every((t) => !t.sql)) return;
    try {
      await api("/api/dashboards", { method: "POST", body: JSON.stringify({ name: newName, tiles: tiles.filter((t) => t.sql) }) });
      setShowNew(false); setNewName(""); setTiles([{ title: "", sql: "" }]); load();
    } catch (e) { setErr(e.message); }
  };

  return (
    <div>
      <PageHeader title="Dashboards" description="Save several SQL tiles together; refreshing re-runs every query live and auto-charts the results."
        actions={canEdit && <button className="btn btn-primary" onClick={() => setShowNew(true)}>New dashboard</button>} />
      <Alert>{err}</Alert>
      {dashboards.length === 0 ? <Empty title="No dashboards yet">Create one from a few SQL tiles.</Empty> : (
        <div className="row" style={{ flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
          {dashboards.map((d) => (
            <div key={d.id} className="row" style={{ gap: 2 }}>
              <button className={"btn" + (selected?.id === d.id ? " btn-primary" : "")} onClick={() => view(d)}>{d.name}</button>
              {canEdit && <button className="btn btn-sm btn-danger" onClick={() => remove(d)} title="Delete dashboard">✕</button>}
            </div>
          ))}
        </div>
      )}
      {busy && <p className="dim">Refreshing tiles…</p>}
      {results?.tiles.map((tile) => (
        <div key={tile.tile_id} className="panel panel-pad" style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>{tile.title}</div>
          {!tile.success && <Alert>{tile.error}</Alert>}
          {tile.success && (<><ResultTable columns={tile.columns} rows={tile.rows.slice(0, 10)} />{tile.chart_type === "bar" && <BarChart columns={tile.columns} rows={tile.rows} />}</>)}
        </div>
      ))}
      {showNew && (
        <Modal title="New dashboard" onClose={() => setShowNew(false)} width={640}
          footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={create}>Create</button></>}>
          <div className="field"><label>Name</label><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} /></div>
          {tiles.map((t, i) => (
            <div key={i} style={{ marginBottom: 12 }}>
              <input className="input" placeholder="Tile title" style={{ marginBottom: 6 }} value={t.title} onChange={(e) => setTiles(tiles.map((x, xi) => (xi === i ? { ...x, title: e.target.value } : x)))} />
              <textarea className="textarea" style={{ minHeight: 70 }} placeholder="SQL" value={t.sql} onChange={(e) => setTiles(tiles.map((x, xi) => (xi === i ? { ...x, sql: e.target.value } : x)))} />
            </div>
          ))}
          <button className="btn" onClick={() => setTiles([...tiles, { title: "", sql: "" }])}>+ Add tile</button>
        </Modal>
      )}
    </div>
  );
}