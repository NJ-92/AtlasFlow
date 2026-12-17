import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal, StatusPill } from "../components/ui";

export function Git({ user }) {
  const [repos, setRepos] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ name: "", remote_url: "", branch: "main", pat_secret_name: "" });
  const [statusModal, setStatusModal] = useState(null);
  const [commitMsg, setCommitMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";

  const load = async () => setRepos(await api("/api/git-repos"));
  useEffect(() => { load(); }, []);
  const create = async () => {
    if (!form.name || !form.remote_url) { setErr("Name and remote URL are required."); return; }
    setBusy(true); setErr("");
    try { await api("/api/git-repos", { method: "POST", body: JSON.stringify(form) }); setShowNew(false); load(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const sync = async (r) => { setBusy(true); try { await api(`/api/git-repos/${r.id}/sync`, { method: "POST" }); load(); } finally { setBusy(false); } };
  const remove = async (r) => { await api(`/api/git-repos/${r.id}`, { method: "DELETE" }); load(); };
  const viewStatus = async (r) => setStatusModal({ repo: r, status: await api(`/api/git-repos/${r.id}/status`) });
  const commit = async () => {
    if (!commitMsg) return;
    setBusy(true);
    try { await api(`/api/git-repos/${statusModal.repo.id}/commit`, { method: "POST", body: JSON.stringify({ message: commitMsg }) }); setCommitMsg(""); viewStatus(statusModal.repo); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="content-narrow">
      <PageHeader title="Git" description="Real git clone/pull/commit/push into the shared notebooks folder. For private repos, reference a PAT stored in Secrets."
        actions={canEdit && <button className="btn btn-primary" onClick={() => setShowNew(true)}>Clone repository</button>} />
      <Alert>{err}</Alert>
      {repos.length === 0 ? <Empty title="No repositories cloned yet" /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Branch</th><th>Last sync</th><th /></tr></thead>
            <tbody>
              {repos.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td><td className="dim mono-cell">{r.branch}</td><td><StatusPill status={r.last_sync_status} /></td>
                  <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                    {canEdit && <button className="btn btn-sm" onClick={() => sync(r)} disabled={busy}>Sync</button>}
                    <button className="btn btn-sm" onClick={() => viewStatus(r)}>Status</button>
                    {user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => remove(r)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {statusModal && (
        <Modal title={statusModal.repo.name} onClose={() => setStatusModal(null)} footer={<button className="btn" onClick={() => setStatusModal(null)}>Close</button>}>
          {statusModal.status.cloned ? (
            <>
              <p className="mono dim" style={{ marginTop: 0 }}>{statusModal.status.last_commit}</p>
              {statusModal.status.dirty ? (
                <>
                  <div className="code-block">{statusModal.status.changed_files.join("\n")}</div>
                  {canEdit && <div className="form-row"><input className="input" style={{ flex: 1 }} placeholder="commit message" value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} /><button className="btn btn-primary" onClick={commit} disabled={busy}>Commit & push</button></div>}
                </>
              ) : <p className="dim">Clean — no changes.</p>}
            </>
          ) : <p className="dim">Not cloned.</p>}
        </Modal>
      )}
      {showNew && (
        <Modal title="Clone a repository" onClose={() => setShowNew(false)}
          footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={create} disabled={busy}>{busy ? "Cloning…" : "Clone"}</button></>}>
          <div className="field"><label>Name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label>Remote URL</label><input className="input" value={form.remote_url} onChange={(e) => setForm({ ...form, remote_url: e.target.value })} placeholder="https://github.com/you/repo.git" /></div>
          <div className="form-row">
            <input className="input" placeholder="branch" value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} />
            <input className="input" placeholder="PAT secret name (private repos)" value={form.pat_secret_name} onChange={(e) => setForm({ ...form, pat_secret_name: e.target.value })} />
          </div>
        </Modal>
      )}
    </div>
  );
}

export function Policies({ user }) {
  const [policies, setPolicies] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ name: "", max_timeout_seconds: "", max_retries: "", allowed_task_types: "", max_cost_usd: "" });
  const [err, setErr] = useState("");
  const load = async () => setPolicies(await api("/api/cluster-policies"));
  useEffect(() => { load(); }, []);
  const create = async () => {
    if (!form.name) return;
    try {
      await api("/api/cluster-policies", { method: "POST", body: JSON.stringify({
        name: form.name,
        max_timeout_seconds: form.max_timeout_seconds ? parseInt(form.max_timeout_seconds) : null,
        max_retries: form.max_retries ? parseInt(form.max_retries) : null,
        allowed_task_types: form.allowed_task_types ? form.allowed_task_types.split(",").map((s) => s.trim()) : null,
        max_cost_usd: form.max_cost_usd || null,
      }) });
      setShowNew(false); setForm({ name: "", max_timeout_seconds: "", max_retries: "", allowed_task_types: "", max_cost_usd: "" }); load();
    } catch (e) { setErr(e.message); }
  };
  const remove = async (id) => { await api(`/api/cluster-policies/${id}`, { method: "DELETE" }); load(); };

  return (
    <div className="content-narrow">
      <PageHeader title="Policies" description="Governed limits a workflow's tasks must stay within. Attach via cluster_policy_name in the workflow JSON."
        actions={user?.role === "admin" && <button className="btn btn-primary" onClick={() => setShowNew(true)}>New policy</button>} />
      <p className="dim" style={{ fontSize: 12.5, marginTop: -10, marginBottom: 16 }}>
        A budget cap here is <strong>enforced</strong>, not just an after-the-fact estimate — a run is stopped once
        its cost crosses the cap, checked between each layer of its DAG. A single very long task can still overshoot
        before the next check point, so this is a real backstop, not an instant kill switch.
      </p>
      <Alert>{err}</Alert>
      {policies.length === 0 ? <Empty title="No policies yet" /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Max timeout</th><th>Max retries</th><th>Allowed types</th><th>Budget cap</th><th /></tr></thead>
            <tbody>
              {policies.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td><td className="dim mono-cell">{p.max_timeout_seconds ?? "unlimited"}</td>
                  <td className="dim mono-cell">{p.max_retries ?? "unlimited"}</td><td className="dim">{p.allowed_task_types?.join(", ") || "any"}</td>
                  <td className="dim mono-cell">{p.max_cost_usd ? `$${p.max_cost_usd}` : "unlimited"}</td>
                  <td>{user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => remove(p.id)}>Delete</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showNew && (
        <Modal title="New policy" onClose={() => setShowNew(false)}
          footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={create}>Create</button></>}>
          <div className="field"><label>Name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label>Max task timeout (seconds)</label><input className="input" value={form.max_timeout_seconds} onChange={(e) => setForm({ ...form, max_timeout_seconds: e.target.value })} /></div>
          <div className="field"><label>Max retries</label><input className="input" value={form.max_retries} onChange={(e) => setForm({ ...form, max_retries: e.target.value })} /></div>
          <div className="field"><label>Allowed task types (comma-separated)</label><input className="input" value={form.allowed_task_types} onChange={(e) => setForm({ ...form, allowed_task_types: e.target.value })} placeholder="sql, python" /></div>
          <div className="field"><label>Enforced budget cap (USD, optional)</label><input className="input" value={form.max_cost_usd} onChange={(e) => setForm({ ...form, max_cost_usd: e.target.value })} placeholder="5.00" /></div>
        </Modal>
      )}
    </div>
  );
}

export function Billing({ user }) {
  const [config, setConfig] = useState(null);
  const [report, setReport] = useState([]);
  const [groupBy, setGroupBy] = useState("user");
  const [err, setErr] = useState("");
  useEffect(() => {
    api("/api/billing/config").then(setConfig).catch(() => {});
    if (user?.role === "admin") api(`/api/billing/usage-report?group_by=${groupBy}`).then(setReport).catch((e) => setErr(e.message));
  }, [groupBy]);

  const checkout = async () => {
    try { const res = await api("/api/billing/checkout", { method: "POST" }); window.location.href = res.url; }
    catch (e) { setErr(e.message); }
  };

  return (
    <div className="content-narrow">
      <PageHeader title="Usage & billing" description="Costs are a configurable $/worker-hour estimate. With Stripe configured, usage is also billed for real via metered subscription." />
      <Alert>{err}</Alert>
      {config?.stripe_enabled
        ? <button className="btn btn-primary" onClick={checkout}>Set up billing (Stripe)</button>
        : <p className="dim">Stripe billing isn't configured — set ATLASFLOW_STRIPE_SECRET_KEY / ATLASFLOW_STRIPE_PRICE_ID to enable.</p>}
      {user?.role === "admin" && (
        <>
          <div className="spread" style={{ marginTop: 22 }}>
            <div className="section-title" style={{ margin: 0 }}>Usage report</div>
            <div className="row">
              <select className="select" style={{ width: 140 }} value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                <option value="user">By user</option><option value="workflow">By workflow</option>
              </select>
              <a className="btn" href={`/api/billing/usage-report?group_by=${groupBy}&format=csv`}>Export CSV</a>
            </div>
          </div>
          {report.length === 0 ? <Empty title="No usage recorded yet" /> : (
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table className="table">
                <thead><tr><th>{groupBy === "user" ? "User" : "Workflow"}</th><th>Est. cost</th><th>Runs</th></tr></thead>
                <tbody>{report.map((r) => <tr key={r.group}><td>{r.group}</td><td className="mono-cell">${r.total_cost_usd}</td><td className="dim">{r.run_count}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}