import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal, StatusPill } from "../components/ui";

const BLANK = { name: "", sql: "", value_column: "", operator: ">", threshold: "", schedule_cron: "", notify_webhook: "" };

export default function Alerts({ user }) {
  const [alerts, setAlerts] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const [historyFor, setHistoryFor] = useState(null);
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState(BLANK);
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";

  const load = async () => setAlerts(await api("/api/alerts"));
  useEffect(() => { load(); }, []);
  const create = async () => {
    if (!form.name || !form.sql || !form.value_column || !form.threshold) { setErr("Fill in name, SQL, column, and threshold."); return; }
    try {
      await api("/api/alerts", { method: "POST", body: JSON.stringify({ ...form, schedule_cron: form.schedule_cron || null, notify_webhook: form.notify_webhook || null }) });
      setShowNew(false); setForm(BLANK); load();
    } catch (e) { setErr(e.message); }
  };
  const checkNow = async (id) => { await api(`/api/alerts/${id}/check`, { method: "POST" }); load(); };
  const togglePause = async (id) => { await api(`/api/alerts/${id}/pause`, { method: "POST" }); load(); };
  const remove = async (id) => { await api(`/api/alerts/${id}`, { method: "DELETE" }); load(); };
  const viewHistory = async (a) => { setHistoryFor(a); setHistory(await api(`/api/alerts/${a.id}/history`)); };

  return (
    <div>
      <PageHeader title="Alerts" description="Get notified when a query result crosses a threshold, on a schedule or on demand."
        actions={canEdit && <button className="btn btn-primary" onClick={() => setShowNew(true)}>New alert</button>} />
      <Alert>{err}</Alert>
      {alerts.length === 0 ? <Empty title="No alerts yet">Create one to watch a metric and notify when it crosses a threshold.</Empty> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Name</th><th>Condition</th><th>Status</th><th>Last value</th><th>Last checked</th><th /></tr></thead>
          <tbody>{alerts.map((a) => (
            <tr key={a.id}>
              <td>{a.name}{a.is_paused ? " (paused)" : ""}</td>
              <td className="mono-cell">{a.value_column} {a.operator} {a.threshold}</td>
              <td><StatusPill status={a.last_status} /></td>
              <td className="dim mono-cell">{a.last_value ?? "—"}</td>
              <td className="dim mono-cell">{a.last_checked_at?.slice(0, 19).replace("T", " ") || "never"}</td>
              <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                {canEdit && <button className="btn btn-sm" onClick={() => checkNow(a.id)}>Check now</button>}
                <button className="btn btn-sm" onClick={() => viewHistory(a)}>History</button>
                {canEdit && <button className="btn btn-sm" onClick={() => togglePause(a.id)}>{a.is_paused ? "Resume" : "Pause"}</button>}
                {user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => remove(a.id)}>Delete</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {historyFor && (
        <Modal title={`History — ${historyFor.name}`} onClose={() => setHistoryFor(null)} footer={<button className="btn" onClick={() => setHistoryFor(null)}>Close</button>}>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>When</th><th>Status</th><th>Value</th></tr></thead>
            <tbody>
              {history.map((h) => <tr key={h.id}><td className="dim mono-cell">{h.checked_at.slice(0, 19).replace("T", " ")}</td><td><StatusPill status={h.status} /></td><td className="mono-cell">{h.value ?? "—"}</td></tr>)}
              {history.length === 0 && <tr><td colSpan={3} className="dim">No checks recorded yet.</td></tr>}
            </tbody>
          </table></div>
        </Modal>
      )}
      {showNew && (
        <Modal title="New alert" onClose={() => setShowNew(false)} width={620}
          footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={create}>Create alert</button></>}>
          <div className="field"><label>Name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="field"><label>SQL (first result row is checked)</label><textarea className="textarea" style={{ minHeight: 80 }} value={form.sql} placeholder="SELECT COUNT(*) as failed_count FROM orders WHERE status = 'failed'" onChange={(e) => setForm({ ...form, sql: e.target.value })} /></div>
          <div className="form-row">
            <div className="field"><label>Column</label><input className="input" value={form.value_column} onChange={(e) => setForm({ ...form, value_column: e.target.value })} /></div>
            <div className="field"><label>Operator</label><select className="select" value={form.operator} onChange={(e) => setForm({ ...form, operator: e.target.value })}>{[">", "<", ">=", "<=", "==", "!="].map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
            <div className="field"><label>Threshold</label><input className="input" value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} /></div>
          </div>
          <div className="field"><label>Schedule (cron, optional)</label><input className="input" value={form.schedule_cron} onChange={(e) => setForm({ ...form, schedule_cron: e.target.value })} placeholder="*/15 * * * *" /></div>
          <div className="field"><label>Notify webhook (optional)</label><input className="input" value={form.notify_webhook} onChange={(e) => setForm({ ...form, notify_webhook: e.target.value })} /></div>
          <Alert>{err}</Alert>
        </Modal>
      )}
    </div>
  );
}