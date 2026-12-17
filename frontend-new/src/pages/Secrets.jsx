import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty } from "../components/ui";

export default function Secrets({ user }) {
  const [secrets, setSecrets] = useState([]);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [err, setErr] = useState("");
  const canEdit = user?.role !== "viewer";
  const load = async () => setSecrets(await api("/api/secrets"));
  useEffect(() => { load(); }, []);
  const create = async () => {
    if (!name || !value) return;
    try { await api("/api/secrets", { method: "POST", body: JSON.stringify({ name, value }) }); setName(""); setValue(""); load(); }
    catch (e) { setErr(e.message); }
  };
  const remove = async (id) => { await api(`/api/secrets/${id}`, { method: "DELETE" }); load(); };

  return (
    <div className="content-narrow">
      <PageHeader title="Secrets" description="Encrypted at rest. Reference in tasks as {{secret:name}}, or by name from the AI Gateway and Git integration." />
      <Alert>{err}</Alert>
      {canEdit && (
        <div className="form-row">
          <div className="field"><label>Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label>Value</label><input className="input" type="password" value={value} onChange={(e) => setValue(e.target.value)} /></div>
          <button className="btn btn-primary" onClick={create}>Add / update</button>
        </div>
      )}
      {secrets.length === 0 ? <Empty title="No secrets yet" /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Name</th><th>Created</th><th /></tr></thead>
          <tbody>{secrets.map((s) => (
            <tr key={s.id}><td className="mono-cell">{s.name}</td><td className="dim mono-cell">{s.created_at?.slice(0, 19).replace("T", " ")}</td>
              <td>{user?.role === "admin" && <button className="btn btn-sm btn-danger" onClick={() => remove(s.id)}>Delete</button>}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}