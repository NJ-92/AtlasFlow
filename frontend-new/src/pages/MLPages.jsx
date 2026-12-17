import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal } from "../components/ui";

export function Models({ user }) {
  const [deployments, setDeployments] = useState([]);
  const [modelName, setModelName] = useState("");
  const [modelVersion, setModelVersion] = useState("latest");
  const [predictInput, setPredictInput] = useState('{"dataframe_records": [{}]}');
  const [predictOutput, setPredictOutput] = useState(null);
  const [predictingId, setPredictingId] = useState(null);
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";

  const load = async () => setDeployments(await api("/api/models/deployments"));
  useEffect(() => { load(); }, []);
  const deploy = async () => {
    if (!modelName) return;
    try { await api("/api/models/deploy", { method: "POST", body: JSON.stringify({ model_name: modelName, model_version: modelVersion }) }); setModelName(""); load(); }
    catch (e) { setErr(e.message); }
  };
  const stop = async (id) => { await api(`/api/models/deployments/${id}`, { method: "DELETE" }); load(); };
  const predict = async (id) => {
    setPredictOutput(null);
    try { setPredictOutput(await api(`/api/models/${id}/predict`, { method: "POST", body: predictInput })); }
    catch (e) { setPredictOutput({ error: e.message }); }
  };

  return (
    <div className="content-narrow">
      <PageHeader title="Model serving" description="Deploy an MLflow-registered model as a live prediction endpoint. Single-instance — no rolling updates or replicas." />
      {canEdit && (
        <div className="form-row">
          <input className="input" placeholder="registered model name" value={modelName} onChange={(e) => setModelName(e.target.value)} />
          <input className="input" placeholder="version (or 'latest')" value={modelVersion} onChange={(e) => setModelVersion(e.target.value)} />
          <button className="btn btn-primary" onClick={deploy}>Deploy</button>
        </div>
      )}
      <Alert>{err}</Alert>
      {deployments.length === 0 ? <Empty title="No models deployed yet" /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Model</th><th>Version</th><th>Status</th><th /></tr></thead>
            <tbody>
              {deployments.map((d) => (
                <>
                  <tr key={d.id}>
                    <td>{d.model_name}</td><td className="dim">{d.model_version}</td>
                    <td><span className={"pill " + (d.status === "running" ? "pill-success" : "pill-danger")}>{d.status}</span></td>
                    <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <button className="btn btn-sm" onClick={() => setPredictingId(predictingId === d.id ? null : d.id)}>Test</button>
                      {user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => stop(d.id)}>Stop</button>}
                    </td>
                  </tr>
                  {predictingId === d.id && (
                    <tr key={d.id + "-p"}><td colSpan={4}>
                      <textarea className="textarea" style={{ minHeight: 70 }} value={predictInput} onChange={(e) => setPredictInput(e.target.value)} />
                      <button className="btn btn-primary" style={{ marginTop: 6 }} onClick={() => predict(d.id)}>Send</button>
                      {predictOutput && <div className="code-block">{JSON.stringify(predictOutput, null, 2)}</div>}
                    </td></tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function Features() {
  const [tables, setTables] = useState([]);
  useEffect(() => { api("/api/feature-tables").then(setTables); }, []);
  return (
    <div className="content-narrow">
      <PageHeader title="Feature store" description="Tables tagged as feature tables. Join to a labels table on the entity key for point-in-time correct training sets (spark_jobs/point_in_time_join.py)." />
      {tables.length === 0 ? <Empty title="No feature tables tagged yet">Tag a table in the Catalog.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Entity key</th><th>Timestamp key</th><th>Rows</th></tr></thead>
            <tbody>{tables.map((t) => <tr key={t.id}><td>{t.name}</td><td className="dim">{t.entity_key || "—"}</td><td className="dim">{t.timestamp_key || "—"}</td><td className="dim">{t.row_count ?? "—"}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AIGateway({ user }) {
  const [routes, setRoutes] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ name: "", provider: "anthropic", model: "claude-sonnet-4-5", api_key_secret_name: "", requests_per_minute: 30 });
  const [err, setErr] = useState("");
  const [logs, setLogs] = useState(null);
  const load = async () => setRoutes(await api("/api/ai-gateway/routes"));
  useEffect(() => { load(); }, []);
  const create = async () => {
    if (!form.name || !form.api_key_secret_name) { setErr("Name and secret name are required."); return; }
    try { await api("/api/ai-gateway/routes", { method: "POST", body: JSON.stringify(form) }); setShowNew(false); load(); }
    catch (e) { setErr(e.message); }
  };
  const toggle = async (r) => { await api(`/api/ai-gateway/routes/${r.id}/toggle`, { method: "POST" }); load(); };
  const remove = async (r) => { await api(`/api/ai-gateway/routes/${r.id}`, { method: "DELETE" }); load(); };
  const viewLogs = async () => setLogs(await api("/api/ai-gateway/logs"));

  return (
    <div className="content-narrow">
      <PageHeader title="AI Gateway" description="Configured LLM routes: provider + model + rate limit, behind one name. API keys come from Secrets."
        actions={user?.role === "admin" && (
          <>
            <button className="btn" onClick={viewLogs}>View logs</button>
            <button className="btn btn-primary" onClick={() => setShowNew(true)}>New route</button>
          </>
        )} />
      <Alert>{err}</Alert>
      {routes.length === 0 ? <Empty title="No routes configured yet" /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Provider</th><th>Model</th><th>Status</th><th /></tr></thead>
            <tbody>
              {routes.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td><td className="dim">{r.provider}</td><td className="dim mono-cell">{r.model}</td>
                  <td><span className={"pill " + (r.is_enabled ? "pill-success" : "pill-danger")}>{r.is_enabled ? "enabled" : "disabled"}</span></td>
                  <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                    {user?.role === "admin" && <button className="btn btn-sm" onClick={() => toggle(r)}>{r.is_enabled ? "Disable" : "Enable"}</button>}
                    {user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => remove(r)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showNew && (
        <Modal title="New AI Gateway route" onClose={() => setShowNew(false)}
          footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={create}>Create</button></>}>
          <div className="field"><label>Name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="form-row">
            <select className="select" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })}>
              <option value="anthropic">Anthropic</option><option value="openai">OpenAI</option>
            </select>
            <input className="input" placeholder="model" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
          </div>
          <div className="field"><label>API key — Secret name</label><input className="input" value={form.api_key_secret_name} onChange={(e) => setForm({ ...form, api_key_secret_name: e.target.value })} /></div>
          <div className="field"><label>Rate limit (req/min)</label><input className="input" value={form.requests_per_minute} onChange={(e) => setForm({ ...form, requests_per_minute: parseInt(e.target.value) || 30 })} /></div>
        </Modal>
      )}
      {logs && (
        <Modal title="Recent calls" onClose={() => setLogs(null)} width={560} footer={<button className="btn" onClick={() => setLogs(null)}>Close</button>}>
          {logs.length === 0 ? <Empty title="No calls yet" /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>When</th><th>User</th><th>Status</th><th>Latency</th></tr></thead>
                <tbody>{logs.map((l) => (
                  <tr key={l.id}>
                    <td className="dim mono-cell">{l.created_at.slice(0, 19).replace("T", " ")}</td>
                    <td>{l.username || "—"}</td>
                    <td><span className={"pill " + (l.success ? "pill-success" : "pill-danger")}>{l.success ? "ok" : "error"}</span></td>
                    <td className="dim mono-cell">{l.latency_ms != null ? `${l.latency_ms}ms` : "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

export function Playground({ user }) {
  const [routes, setRoutes] = useState([]);
  const [routeName, setRouteName] = useState("");
  const [system, setSystem] = useState("You are a helpful assistant.");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { api("/api/ai-gateway/routes").then((rs) => { setRoutes(rs); if (rs.length) setRouteName(rs[0].name); }); }, []);

  const send = async () => {
    if (!input.trim() || !routeName) return;
    const next = [...messages, { role: "user", content: input }];
    setMessages(next); setInput(""); setBusy(true); setErr("");
    try {
      const res = await api("/api/ai-gateway/chat", { method: "POST", body: JSON.stringify({ route_name: routeName, messages: next, system }) });
      setMessages([...next, { role: "assistant", content: res.content }]);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="content-narrow">
      <PageHeader title="Playground" description="Test prompts against a configured AI Gateway route." />
      {routes.length === 0 ? <Empty title="No routes configured">Add one in AI Gateway first.</Empty> : (
        <>
          <div className="form-row">
            <select className="select" value={routeName} onChange={(e) => setRouteName(e.target.value)}>
              {routes.map((r) => <option key={r.name} value={r.name}>{r.name} ({r.model})</option>)}
            </select>
            <input className="input" style={{ flex: 1 }} placeholder="system prompt" value={system} onChange={(e) => setSystem(e.target.value)} />
          </div>
          <div className="panel panel-pad" style={{ minHeight: 200, marginBottom: 12 }}>
            {messages.map((m, i) => (
              <div key={i} style={{ marginBottom: 10 }}>
                <div className="mono" style={{ fontSize: 11, color: m.role === "user" ? "var(--primary)" : "var(--success)" }}>{m.role}</div>
                <div style={{ whiteSpace: "pre-wrap" }}>{m.content}</div>
              </div>
            ))}
            {messages.length === 0 && <p className="dim">Send a message to start.</p>}
          </div>
          <Alert>{err}</Alert>
          <div className="form-row">
            <input className="input" style={{ flex: 1 }} placeholder="Type a message…" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} disabled={user?.role === "viewer"} />
            <button className="btn btn-primary" onClick={send} disabled={busy || user?.role === "viewer"}>{busy ? "…" : "Send"}</button>
          </div>
        </>
      )}
    </div>
  );
}