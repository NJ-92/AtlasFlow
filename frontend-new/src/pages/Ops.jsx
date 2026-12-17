import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal } from "../components/ui";

export function PythonPage({ user }) {
  const [code, setCode] = useState(
    "# 'tables' is a dict of {table_name: path}\nfrom deltalake import DeltaTable\n\nprint('available tables:', list(tables.keys()))\n\n# df = DeltaTable(tables['your_table']).to_pandas()\n# task_output = {'rows': len(df)}"
  );
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true); setResult(null);
    try { setResult(await api("/api/python/run", { method: "POST", body: JSON.stringify({ code }) })); }
    catch (e) { setResult({ success: false, logs: e.message, output: {} }); }
    finally { setBusy(false); }
  };

  return (
    <div className="content-narrow">
      <PageHeader title="Python" description="Quick in-process analysis (pandas + deltalake) against catalog tables. For distributed work, use a spark_submit workflow task." />
      <textarea className="textarea" style={{ minHeight: 220 }} value={code} onChange={(e) => setCode(e.target.value)} spellCheck="false" />
      <div style={{ marginTop: 10 }}>
        <button className="btn btn-primary" onClick={run} disabled={busy || user?.role === "viewer"}>{busy ? "Running…" : "Run"}</button>
      </div>
      {result && (
        <div style={{ marginTop: 14 }}>
          <span className={"pill " + (result.success ? "pill-success" : "pill-danger")}>{result.success ? "success" : "error"}</span>
          <div className="code-block">{result.logs?.trim() || "(no output)"}</div>
          {result.output && Object.keys(result.output).length > 0 && (
            <div className="code-block" style={{ color: "var(--primary)" }}>task_output → {JSON.stringify(result.output)}</div>
          )}
        </div>
      )}
    </div>
  );
}

export function Notebooks({ user }) {
  const [notebooks, setNotebooks] = useState([]);
  const [scheduling, setScheduling] = useState(null);
  const [params, setParams] = useState([{ key: "", value: "" }]);
  const [cron, setCron] = useState("");
  const [created, setCreated] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => { api("/api/notebooks").then(setNotebooks); }, []);

  const submit = async () => {
    setErr(""); setCreated(null);
    const paramObj = {};
    params.forEach((p) => { if (p.key) paramObj[p.key] = p.value; });
    try {
      const wf = await api("/api/notebooks/quick-schedule", {
        method: "POST",
        body: JSON.stringify({ notebook_path: scheduling.path, params: paramObj, schedule_cron: cron || null }),
      });
      setCreated(wf); setScheduling(null); setParams([{ key: "", value: "" }]); setCron("");
    } catch (e) { setErr(e.message); }
  };

  return (
    <div className="content-narrow">
      <PageHeader title="Notebooks" description={<>Edit at <a href="http://localhost:8888" target="_blank" rel="noopener noreferrer">Jupyter Lab</a>. Use Quick Schedule to set parameters and turn one into a workflow.</>} />
      {created && <div className="alert alert-success">Created workflow "{created.name}" — find it in Workflows to trigger it.</div>}
      {notebooks.length === 0 ? <Empty title="No notebooks found in ./notebooks" /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Path</th><th /></tr></thead>
            <tbody>
              {notebooks.map((n) => (
                <tr key={n.path}>
                  <td>{n.name}</td>
                  <td className="dim mono-cell">{n.path}</td>
                  <td>{user?.role !== "viewer" && <button className="btn btn-sm" onClick={() => setScheduling(n)}>Quick schedule</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {scheduling && (
        <Modal title={`Quick schedule — ${scheduling.name}`} onClose={() => setScheduling(null)}
          footer={<><button className="btn" onClick={() => setScheduling(null)}>Cancel</button><button className="btn btn-primary" onClick={submit}>Create workflow</button></>}>
          <div className="section-title" style={{ marginTop: 0 }}>Parameters</div>
          {params.map((p, i) => (
            <div className="form-row" key={i}>
              <input className="input" placeholder="key" value={p.key} onChange={(e) => setParams(params.map((x, xi) => (xi === i ? { ...x, key: e.target.value } : x)))} />
              <input className="input" placeholder="value" value={p.value} onChange={(e) => setParams(params.map((x, xi) => (xi === i ? { ...x, value: e.target.value } : x)))} />
            </div>
          ))}
          <button className="btn" onClick={() => setParams([...params, { key: "", value: "" }])}>+ Add parameter</button>
          <div className="field" style={{ marginTop: 14 }}>
            <label>Schedule (cron, optional)</label>
            <input className="input" value={cron} onChange={(e) => setCron(e.target.value)} placeholder="0 6 * * *" />
          </div>
          <Alert>{err}</Alert>
        </Modal>
      )}
    </div>
  );
}

export function Compute() {
  const [status, setStatus] = useState(null);
  const [autoscale, setAutoscale] = useState(null);
  useEffect(() => {
    const load = () => {
      api("/api/cluster/status").then(setStatus).catch(() => {});
      api("/api/cluster/autoscaler/status").then(setAutoscale).catch(() => {});
    };
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="content-narrow">
      <PageHeader title="Compute" description="Live Spark cluster status. Scale manually with `docker compose up --scale spark-worker-1=N`, or enable the auto-scale controller." />
      {!status?.reachable ? (
        <div className="alert alert-error">Cluster unreachable{status?.error ? `: ${status.error}` : ""}. See Diagnostics.</div>
      ) : (
        <>
          <div className="grid-stats" style={{ marginBottom: 18 }}>
            <div className="stat"><div className="stat-value">{status.cores_used}/{status.cores_total}</div><div className="stat-label">Cores</div></div>
            <div className="stat"><div className="stat-value">{status.memory_used_mb}/{status.memory_total_mb}</div><div className="stat-label">Memory (MB)</div></div>
            <div className="stat"><div className="stat-value">{status.running_apps}</div><div className="stat-label">Running apps</div></div>
            <div className="stat"><div className="stat-value">{status.completed_apps}</div><div className="stat-label">Completed</div></div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Worker</th><th>State</th><th>Cores used</th><th>Memory used</th></tr></thead>
              <tbody>
                {status.workers.map((w) => (
                  <tr key={w.id}>
                    <td className="mono-cell">{w.id}</td>
                    <td><span className={"pill " + (w.state === "ALIVE" ? "pill-success" : "pill-danger")}>{w.state}</span></td>
                    <td className="dim mono-cell">{w.coresused}/{w.cores}</td>
                    <td className="dim mono-cell">{w.memoryused}/{w.memory}MB</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="section-title">Auto-scale controller</div>
      {!autoscale?.enabled ? (
        <p className="dim">Disabled. Set <code>ATLASFLOW_AUTOSCALE_ENABLED=true</code> (requires the docker.sock mount — see SECURITY.md).</p>
      ) : (
        <div className="mono dim" style={{ fontSize: 13 }}>
          <div>extra workers: {autoscale.current_extra_workers} (range {autoscale.min_workers}–{autoscale.max_workers})</div>
          <div>last action: {autoscale.last_action}</div>
        </div>
      )}
    </div>
  );
}