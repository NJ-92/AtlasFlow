import { useState, useEffect } from "react";
import { api, newOperationId, cancelOperation } from "../lib/api";
import { PageHeader, Alert, ResultTable, BarChart, Empty, Modal } from "../components/ui";

const DEFAULT_SQL = "SELECT 1 AS example";

export default function SqlEditor({ user }) {
  const [sql, setSql] = useState(DEFAULT_SQL);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [opId, setOpId] = useState(null);
  const [params, setParams] = useState({});
  const [history, setHistory] = useState(null);
  const [tables, setTables] = useState([]);

  useEffect(() => {
    api("/api/tables").then(setTables).catch(() => {});
  }, []);

  // :paramName tokens get an input box automatically, the way a parameterised
  // query in any SQL tool does.
  const detected = [...new Set((sql.match(/(?<!:):([a-zA-Z_][a-zA-Z0-9_]*)/g) || []).map((p) => p.slice(1)))];

  const run = async () => {
    const operation_id = newOperationId("sql");
    setOpId(operation_id);
    setBusy(true);
    setErr("");
    setResult(null);
    try {
      setResult(await api("/api/sql/query", {
        method: "POST",
        body: JSON.stringify({ sql, limit: 200, params, operation_id }),
      }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
      setOpId(null);
    }
  };

  const stop = async () => {
    if (!opId) return;
    try {
      await cancelOperation(opId);
    } catch (e) {
      setErr(e.message);
    }
  };

  const canRun = user?.role !== "viewer";

  return (
    <div className="content-narrow">
      <PageHeader
        title="SQL editor"
        description="Queries run on the Spark cluster against Delta tables. Reference a catalog table by name, or use :paramName to add an input for it."
        actions={<button className="btn" onClick={async () => setHistory(await api("/api/sql/history"))}>History</button>}
      />

      {tables.length > 0 && (
        <p className="dim" style={{ fontSize: 12.5, marginTop: -10, marginBottom: 14 }}>
          Available tables:{" "}
          {tables.map((t, i) => (
            <span key={t.id}>
              {i > 0 && ", "}
              <code style={{ cursor: "pointer" }} onClick={() => setSql(`SELECT * FROM ${t.name} LIMIT 100`)}>{t.name}</code>
            </span>
          ))}
        </p>
      )}

      <textarea className="textarea" value={sql} onChange={(e) => setSql(e.target.value)} spellCheck="false" />

      {detected.length > 0 && (
        <div className="form-row" style={{ marginTop: 12 }}>
          {detected.map((p) => (
            <div className="field" key={p} style={{ width: 170 }}>
              <label>{p}</label>
              <input className="input" value={params[p] || ""} onChange={(e) => setParams({ ...params, [p]: e.target.value })} />
            </div>
          ))}
        </div>
      )}

      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn btn-primary" onClick={run} disabled={busy || !canRun}>
          {busy ? "Running…" : "Run query"}
        </button>
        {busy && <button className="btn btn-danger" onClick={stop}>Stop</button>}
        {!canRun && <span className="dim" style={{ fontSize: 12.5 }}>Viewers can't run queries.</span>}
      </div>

      <Alert>{err}</Alert>

      {result && (
        <div style={{ marginTop: 18 }}>
          <div className="dim mono" style={{ fontSize: 12, marginBottom: 7 }}>
            {result.row_count} row{result.row_count === 1 ? "" : "s"}
          </div>
          <ResultTable columns={result.columns} rows={result.rows} />
          <BarChart columns={result.columns} rows={result.rows} />
        </div>
      )}

      {history && (
        <Modal title="Query history" onClose={() => setHistory(null)} width={620}
          footer={<button className="btn" onClick={() => setHistory(null)}>Close</button>}>
          {history.length === 0 ? (
            <Empty title="No queries yet">Run a query and it'll show up here.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>When</th><th>User</th><th>Query</th><th /></tr></thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="mono-cell">{h.timestamp?.slice(0, 19).replace("T", " ")}</td>
                      <td>{h.username || "—"}</td>
                      <td className="mono-cell" style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.sql}</td>
                      <td><button className="btn btn-sm" onClick={() => { setSql(h.sql); setHistory(null); }}>Load</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
