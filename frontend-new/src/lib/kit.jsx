import { useState, useEffect, useCallback } from "react";
import { api } from "./api";
import { Modal, Alert, Empty } from "../components/ui";

export function useLoad(path) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const reload = useCallback(async () => { try { setData(await api(path)); setErr(""); } catch (e) { setErr(e.message); } }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return [data, reload, err];
}

export function DataTable({ cols, rows, empty, onRow }) {
  if (!rows) return <p className="dim">Loading…</p>;
  if (!rows.length) return <Empty title={empty || "Nothing here yet"} />;
  return (
    <div className="table-wrap"><table className="table">
      <thead><tr>{cols.map((c, i) => <th key={i}>{c.h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={r.id || i} style={onRow ? { cursor: "pointer" } : undefined} onClick={onRow ? () => onRow(r) : undefined}>
          {cols.map((c, j) => <td key={j} className={c.cls}>{c.v(r)}</td>)}
        </tr>))}
      </tbody>
    </table></div>
  );
}

export function FormModal({ title, fields, onSubmit, onClose, submit = "Create", width }) {
  const [vals, setVals] = useState(Object.fromEntries(fields.map((f) => [f.k, f.def ?? ""])));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setVals({ ...vals, [k]: v });
  const go = async () => { setBusy(true); setErr(""); try { await onSubmit(vals); } catch (e) { setErr(e.message); setBusy(false); } };
  return (
    <Modal title={title} onClose={onClose} width={width}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={go} disabled={busy}>{busy ? "Working…" : submit}</button></>}>
      {fields.map((f) => (
        <div className="field" key={f.k}><label>{f.label}</label>
          {f.type === "select" ? <select className="select" value={vals[f.k]} onChange={(e) => set(f.k, e.target.value)}>{f.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
            : f.type === "textarea" ? <textarea className="textarea" style={{ minHeight: f.h || 90 }} value={vals[f.k]} placeholder={f.ph} onChange={(e) => set(f.k, e.target.value)} />
            : <input className="input" type={f.type || "text"} value={vals[f.k]} placeholder={f.ph} onChange={(e) => set(f.k, e.target.value)} />}
          {f.help && <div className="dim" style={{ fontSize: 12, marginTop: 3 }}>{f.help}</div>}
        </div>))}
      <Alert>{err}</Alert>
    </Modal>
  );
}

export const ts = (s) => (s ? s.slice(0, 19).replace("T", " ") : "—");