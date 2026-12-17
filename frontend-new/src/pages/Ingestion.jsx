import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, ResultTable } from "../components/ui";

export default function Ingestion({ user }) {
  const [sources, setSources] = useState([]);
  const [step, setStep] = useState(1);
  const [sourceType, setSourceType] = useState("postgres");
  const [form, setForm] = useState({ name: "", host: "", port: "5432", database: "", username: "", password: "", url: "", method: "GET", auth_token: "", response_path: "" });
  const [query, setQuery] = useState("");
  const [savedSourceId, setSavedSourceId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [tableName, setTableName] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [syncMode, setSyncMode] = useState("full");
  const [watermarkColumn, setWatermarkColumn] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState(null);
  const [syncingId, setSyncingId] = useState(null);

  const canEdit = user?.role !== "viewer";
  const loadSources = async () => setSources(await api("/api/ingestion/sources"));
  useEffect(() => { loadSources(); }, []);

  const deleteSource = async (s) => {
    if (!confirm(`Delete connection "${s.name}"? Tables already ingested from it are unaffected.`)) return;
    await api(`/api/ingestion/sources/${s.id}`, { method: "DELETE" });
    loadSources();
  };

  const syncNow = async (s) => {
    setSyncingId(s.id); setErr("");
    try { await api(`/api/ingestion/sources/${s.id}/sync`, { method: "POST" }); loadSources(); }
    catch (e) { setErr(e.message); }
    finally { setSyncingId(null); }
  };

  const reset = () => {
    setStep(1); setForm({ name: "", host: "", port: "5432", database: "", username: "", password: "", url: "", method: "GET", auth_token: "", response_path: "" });
    setQuery(""); setSavedSourceId(null); setPreview(null); setTableName(""); setResult(null); setErr("");
    setSyncMode("full"); setWatermarkColumn("");
  };

  const saveSource = async () => {
    setErr("");
    try {
      const payload = { name: form.name, source_type: sourceType, ...form };
      const s = await api("/api/ingestion/sources", { method: "POST", body: JSON.stringify(payload) });
      setSavedSourceId(s.id);
      setStep(3);
    } catch (e) { setErr(e.message); }
  };

  const runPreview = async () => {
    setBusy(true); setErr(""); setPreview(null);
    try { setPreview(await api(`/api/ingestion/sources/${savedSourceId}/preview`, { method: "POST", body: JSON.stringify({ query }) })); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const runIngest = async () => {
    if (!tableName) { setErr("Name the table first"); return; }
    setBusy(true); setErr("");
    try {
      const table = await api(`/api/ingestion/sources/${savedSourceId}/ingest`, { method: "POST", body: JSON.stringify({ query, table_name: tableName, visibility, sync_mode: syncMode, watermark_column: watermarkColumn || null }) });
      setResult(table);
      loadSources();
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="content-narrow">
      <PageHeader
        title="Data Ingestion"
        description="Connect a database or API and land it as a table. Postgres/MySQL reads run distributed via real Spark JDBC."
        actions={canEdit && <button className="btn btn-primary" onClick={reset}>New ingestion</button>}
      />

      <div className="section-title">Connected sources</div>
      <div className="table-wrap" style={{ marginBottom: 20 }}>
        <table className="table">
          <thead><tr><th>Name</th><th>Type</th><th>Sync</th><th>Last synced</th><th /></tr></thead>
          <tbody>{sources.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td>
              <td className="dim">{s.source_type}</td>
              <td className="dim">
                {s.sync_mode === "incremental" ? <span className="pill pill-success">incremental{s.watermark_column ? ` (${s.watermark_column})` : ""}</span> : "full refresh"}
              </td>
              <td className="dim mono-cell">{s.last_synced_at ? s.last_synced_at.slice(0, 19).replace("T", " ") : "never"}</td>
              <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                {canEdit && s.target_table_name && (
                  <button className="btn btn-sm" disabled={syncingId === s.id} onClick={() => syncNow(s)}>{syncingId === s.id ? "Syncing…" : "Sync now"}</button>
                )}
                {user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => deleteSource(s)}>Delete</button>}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <Alert>{err}</Alert>

      {canEdit && (
        <div className="panel panel-pad">
          {step === 1 && (
            <>
              <div className="section-title" style={{ marginTop: 0 }}>1. Pick a source</div>
              <div className="form-row">
                <select className="select" value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
                  <option value="postgres">PostgreSQL</option><option value="mysql">MySQL</option><option value="rest_api">REST API</option>
                </select>
                <button className="btn btn-primary" onClick={() => setStep(2)}>Next</button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="section-title" style={{ marginTop: 0 }}>2. Connect</div>
              <div className="field"><label>Connection name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              {sourceType !== "rest_api" ? (
                <>
                  <div className="form-row">
                    <input className="input" placeholder="host" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} />
                    <input className="input" style={{ width: 90 }} placeholder="port" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} />
                    <input className="input" placeholder="database" value={form.database} onChange={(e) => setForm({ ...form, database: e.target.value })} />
                  </div>
                  <div className="form-row">
                    <input className="input" placeholder="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
                    <input className="input" type="password" placeholder="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                  </div>
                </>
              ) : (
                <>
                  <div className="field"><label>URL</label><input className="input" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://api.example.com/orders" /></div>
                  <div className="form-row">
                    <input className="input" placeholder="auth token (optional)" value={form.auth_token} onChange={(e) => setForm({ ...form, auth_token: e.target.value })} />
                    <input className="input" placeholder="response path (e.g. data.records)" value={form.response_path} onChange={(e) => setForm({ ...form, response_path: e.target.value })} />
                  </div>
                </>
              )}
              <Alert>{err}</Alert>
              <div className="row">
                <button className="btn" onClick={() => setStep(1)}>Back</button>
                <button className="btn btn-primary" onClick={saveSource}>Save & continue</button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="section-title" style={{ marginTop: 0 }}>3. Preview & land as a table</div>
              {sourceType !== "rest_api" && (
                <div className="field">
                  <label>Table name or subquery</label>
                  <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="orders, or (SELECT * FROM orders WHERE ...) t" />
                </div>
              )}
              <button className="btn" onClick={runPreview} disabled={busy}>{busy ? "Loading…" : "Preview"}</button>
              {preview && <ResultTable columns={preview.columns} rows={preview.rows} maxRows={10} />}

              <div className="field" style={{ marginTop: 14 }}>
                <label>Sync mode</label>
                <select className="select" value={syncMode} onChange={(e) => setSyncMode(e.target.value)}>
                  <option value="full">Full refresh — re-pull everything each time</option>
                  <option value="incremental">Incremental — only pull what's new since last sync</option>
                </select>
              </div>
              {syncMode === "incremental" && sourceType !== "rest_api" && (
                <div className="field">
                  <label>Watermark column</label>
                  <input className="input" value={watermarkColumn} onChange={(e) => setWatermarkColumn(e.target.value)} placeholder="updated_at, or an auto-incrementing id" />
                  <div className="dim" style={{ fontSize: 12, marginTop: 3 }}>Must be a column that only increases (a timestamp or an incrementing id). Each sync pulls rows where this is greater than the highest value seen so far.</div>
                </div>
              )}
              {syncMode === "incremental" && sourceType === "rest_api" && (
                <p className="dim" style={{ fontSize: 12.5 }}>Each sync appends the API's response rather than replacing the table. If the URL contains <code>{"{last_sync}"}</code>, it's replaced with the timestamp of the last successful sync.</p>
              )}

              <div className="form-row" style={{ marginTop: 14 }}>
                <input className="input" placeholder="table name" value={tableName} onChange={(e) => setTableName(e.target.value)} />
                <select className="select" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                  <option value="public">Public</option><option value="restricted">Restricted</option>
                </select>
                <button className="btn btn-primary" onClick={runIngest} disabled={busy}>{busy ? "Ingesting…" : "Ingest"}</button>
              </div>
              <Alert>{err}</Alert>
              {result && <div className="alert alert-success">Created "{result.name}" ({result.row_count} rows) — see it in the Catalog.</div>}
            </>
          )}
        </div>
      )}
    </div>
  );
}