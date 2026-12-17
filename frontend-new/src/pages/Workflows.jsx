import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal, StatusPill, StatusDot } from "../components/ui";

const EXAMPLE = {
  name: "daily_sales_etl", description: "Extract, transform, and validate sales data", schedule_cron: "0 2 * * *", on_failure_webhook: null,
  tasks: [
    { key: "extract", type: "shell", command: "echo 'pulling raw files'", depends_on: [], params: {}, retries: 0, timeout_seconds: 600 },
    { key: "transform", type: "sql", command: "SELECT * FROM raw_sales", depends_on: ["extract"], params: {}, retries: 1, timeout_seconds: 1800 },
  ],
};

export default function Workflows({ user }) {
  const [workflows, setWorkflows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [runs, setRuns] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";
  const canAdmin = user?.role === "admin";

  const load = async () => {
    try {
      const wfs = await api("/api/workflows");
      setWorkflows(wfs);
      if (selected) setSelected(wfs.find((w) => w.id === selected.id) || null);
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!selected) return;
    const poll = async () => {
      const rs = await api(`/api/workflows/${selected.id}/runs`);
      setRuns(rs);
      setSelectedRun((prev) => (prev ? rs.find((r) => r.id === prev.id) || rs[0] : rs[0]) || null);
    };
    poll();
    const id = setInterval(poll, 2500);
    return () => clearInterval(id);
  }, [selected?.id]);

  const trigger = async () => { await api(`/api/workflows/${selected.id}/trigger`, { method: "POST" }); };
  const togglePause = async () => { await api(`/api/workflows/${selected.id}/pause`, { method: "POST" }); load(); };
  const clone = async () => { const c = await api(`/api/workflows/${selected.id}/clone`, { method: "POST" }); await load(); setSelected(c); };
  const remove = async () => {
    if (!confirm(`Delete "${selected.name}"?`)) return;
    await api(`/api/workflows/${selected.id}`, { method: "DELETE" }); setSelected(null); load();
  };

  if (selected) {
    return <WorkflowDetail wf={selected} runs={runs} run={selectedRun} setRun={setSelectedRun} canEdit={canEdit} canAdmin={canAdmin}
      onBack={() => setSelected(null)} onTrigger={trigger} onPause={togglePause} onClone={clone} onDelete={remove} />;
  }

  return (
    <div>
      <PageHeader title="Workflows" description="DAG-based jobs with retries, scheduling, conditional tasks, and task-value passing."
        actions={canEdit && <button className="btn btn-primary" onClick={() => setShowNew(true)}>Create workflow</button>} />
      <Alert>{err}</Alert>
      {workflows.length === 0 ? <Empty title="No workflows yet">Create one to orchestrate scheduled or on-demand pipelines.</Empty> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Schedule</th><th>Next run</th><th>Last status</th></tr></thead>
            <tbody>
              {workflows.map((w) => (
                <tr key={w.id} style={{ cursor: "pointer" }} onClick={() => setSelected(w)}>
                  <td><div className="row" style={{ gap: 7 }}><StatusDot status={w.last_run_status} /><a>{w.name}</a>{w.is_paused && <span className="dim"> (paused)</span>}</div></td>
                  <td className="mono-cell">{w.schedule_cron || "manual"}</td>
                  <td className="mono-cell">{w.next_run_at?.slice(0, 16).replace("T", " ") || "—"}</td>
                  <td>{w.last_run_status ? <StatusPill status={w.last_run_status} /> : <span className="dim">never run</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showNew && <NewWorkflowModal onClose={() => setShowNew(false)} onCreated={() => { setShowNew(false); load(); }} />}
    </div>
  );
}

function NewWorkflowModal({ onClose, onCreated }) {
  const [text, setText] = useState(JSON.stringify(EXAMPLE, null, 2));
  const [err, setErr] = useState("");
  const submit = async () => {
    try { await api("/api/workflows", { method: "POST", body: JSON.stringify(JSON.parse(text)) }); onCreated(); }
    catch (e) { setErr(e.message); }
  };
  return (
    <Modal title="New workflow" onClose={onClose} width={680}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit}>Create</button></>}>
      <p className="dim" style={{ marginTop: 0, fontSize: 12.5 }}>
        Tasks reference each other by <code>key</code> in <code>depends_on</code>. Types: python / shell / spark_submit / sql / notebook.
        See INTEGRATION.md for <code>run_if</code>, <code>sql_params</code>, and secret/task-value placeholders.
      </p>
      <textarea className="textarea" style={{ minHeight: 340 }} value={text} onChange={(e) => setText(e.target.value)} spellCheck="false" />
      <Alert>{err}</Alert>
    </Modal>
  );
}

function WorkflowDetail({ wf, runs, run, setRun, canEdit, canAdmin, onBack, onTrigger, onPause, onClone, onDelete }) {
  return (
    <div>
      <div className="breadcrumb" style={{ marginBottom: 12 }}>
        <span className="crumb" onClick={onBack}>Workflows</span><span className="sep">/</span><span className="crumb current">{wf.name}</span>
      </div>
      <PageHeader title={wf.name} description={wf.description}
        actions={canEdit && (<>
          <button className="btn btn-primary" onClick={onTrigger}>Run now</button>
          <button className="btn" onClick={onPause}>{wf.is_paused ? "Resume" : "Pause"}</button>
          <button className="btn" onClick={onClone}>Clone</button>
          {canAdmin && <button className="btn btn-danger" onClick={onDelete}>Delete</button>}
        </>)} />
      <div className="section-title">Tasks</div>
      <div className="table-wrap" style={{ marginBottom: 20 }}>
        <table className="table">
          <thead><tr><th>Key</th><th>Type</th><th>Depends on</th></tr></thead>
          <tbody>{wf.tasks.map((t) => <tr key={t.key}><td className="mono-cell">{t.key}</td><td className="dim">{t.type}</td><td className="mono-cell">{t.depends_on?.join(", ") || "—"}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="section-title">Run history</div>
      {runs.length === 0 ? <Empty title="No runs yet">{canEdit ? 'Click "Run now" to trigger the first one.' : "Nothing has run yet."}</Empty> : (
        <div className="row" style={{ flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {runs.map((r) => (
            <button key={r.id} className={"btn btn-sm" + (run?.id === r.id ? " btn-primary" : "")} onClick={() => setRun(r)}>
              <StatusDot status={r.status} /> {r.started_at?.slice(5, 16).replace("T", " ")}{r.estimated_cost_usd > 0 && ` · $${r.estimated_cost_usd}`}
            </button>
          ))}
        </div>
      )}
      {run && (<>
        <div className="section-title">Task runs — {run.id.slice(0, 8)}</div>
        {run.task_runs.map((tr) => (
          <div key={tr.id} className="panel panel-pad" style={{ marginBottom: 8 }}>
            <div className="spread"><div className="row" style={{ gap: 8 }}><StatusPill status={tr.status} /><span className="mono">{tr.task_key}</span></div><span className="dim" style={{ fontSize: 12 }}>attempt {tr.attempt || 1}</span></div>
            {tr.logs && <div className="code-block">{tr.logs.trim()}</div>}
            {tr.output && Object.keys(tr.output).length > 0 && <div className="code-block" style={{ color: "var(--primary)" }}>output → {JSON.stringify(tr.output)}</div>}
          </div>
        ))}
        <RunComments runId={run.id} />
      </>)}
    </div>
  );
}

function RunComments({ runId }) {
  const [comments, setComments] = useState([]);
  const [text, setText] = useState("");
  const load = async () => setComments(await api(`/api/runs/${runId}/comments`));
  useEffect(() => { load(); }, [runId]);
  const post = async () => {
    if (!text.trim()) return;
    await api(`/api/runs/${runId}/comments`, { method: "POST", body: JSON.stringify({ text }) }); setText(""); load();
  };
  return (
    <div style={{ marginTop: 18 }}>
      <div className="section-title">Comments</div>
      {comments.map((c) => (
        <div key={c.id} style={{ marginBottom: 8, fontSize: 13 }}>
          <span className="mono" style={{ color: "var(--primary)" }}>{c.username || "unknown"}</span>
          <span className="dim" style={{ fontSize: 11, marginLeft: 8 }}>{c.created_at.slice(0, 19).replace("T", " ")}</span>
          <div>{c.text}</div>
        </div>
      ))}
      <div className="form-row">
        <input className="input" style={{ flex: 1 }} placeholder="Add a comment…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && post()} />
        <button className="btn btn-primary" onClick={post}>Post</button>
      </div>
    </div>
  );
}