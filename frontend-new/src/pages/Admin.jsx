import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty } from "../components/ui";

export function Users() {
  const [users, setUsers] = useState([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("viewer");
  const [err, setErr] = useState("");
  const load = async () => setUsers(await api("/api/auth/users"));
  useEffect(() => { load(); }, []);
  const create = async () => {
    if (!username || !password) return;
    try { await api("/api/auth/users", { method: "POST", body: JSON.stringify({ username, password, role }) }); setUsername(""); setPassword(""); load(); }
    catch (e) { setErr(e.message); }
  };
  return (
    <div className="content-narrow">
      <PageHeader title="Users" description="Create accounts and assign roles." />
      <Alert>{err}</Alert>
      <div className="form-row">
        <div className="field"><label>Username</label><input className="input" value={username} onChange={(e) => setUsername(e.target.value)} /></div>
        <div className="field"><label>Password</label><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <div className="field"><label>Role</label><select className="select" value={role} onChange={(e) => setRole(e.target.value)}><option value="viewer">viewer</option><option value="editor">editor</option><option value="admin">admin</option></select></div>
        <button className="btn btn-primary" onClick={create}>Create user</button>
      </div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Username</th><th>Role</th><th>Active</th></tr></thead>
        <tbody>{users.map((u) => <tr key={u.id}><td>{u.username}</td><td className="dim">{u.role}</td><td className="dim">{u.is_active ? "yes" : "no"}</td></tr>)}</tbody>
      </table></div>
    </div>
  );
}

export function Audit() {
  const [logs, setLogs] = useState([]);
  useEffect(() => { api("/api/audit-logs").then(setLogs); }, []);
  return (
    <div className="content-narrow">
      <PageHeader title="Audit log" description="Every login and mutating action, with who and when." />
      {logs.length === 0 ? <Empty title="No activity yet" /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>When</th><th>User</th><th>Action</th><th>Resource</th></tr></thead>
          <tbody>{logs.map((l) => (
            <tr key={l.id}><td className="dim mono-cell">{l.timestamp?.slice(0, 19).replace("T", " ")}</td><td>{l.username || "—"}</td><td className="mono-cell">{l.action}</td><td className="dim">{l.resource || "—"}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

export function Tokens() {
  const [tokens, setTokens] = useState([]);
  const [availableScopes, setAvailableScopes] = useState([]);
  const [name, setName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState([]);
  const [expiresInDays, setExpiresInDays] = useState("");
  const [newToken, setNewToken] = useState(null);
  const [err, setErr] = useState("");
  const load = async () => setTokens(await api("/api/auth/tokens"));
  useEffect(() => { load(); api("/api/auth/scopes").then((r) => setAvailableScopes(r.scopes)); }, []);
  const toggle = (s) => setSelectedScopes(selectedScopes.includes(s) ? selectedScopes.filter((x) => x !== s) : [...selectedScopes, s]);
  const create = async () => {
    if (!name || selectedScopes.length === 0) { setErr("Name it and pick at least one scope."); return; }
    try {
      const t = await api("/api/auth/tokens", { method: "POST", body: JSON.stringify({ name, scopes: selectedScopes, expires_in_days: expiresInDays ? parseInt(expiresInDays) : null }) });
      setNewToken(t.token); setName(""); setSelectedScopes([]); setExpiresInDays(""); load();
    } catch (e) { setErr(e.message); }
  };
  const revoke = async (t) => { await api(`/api/auth/tokens/${t.id}`, { method: "DELETE" }); load(); };

  return (
    <div className="content-narrow">
      <PageHeader title="Access tokens" description="Scoped tokens — a token can only narrow what you can already do, never grant more." />
      <Alert>{err}</Alert>
      {newToken && <div className="panel panel-pad" style={{ marginBottom: 14 }}><div style={{ color: "var(--warning)", fontSize: 13, marginBottom: 6 }}>Copy this now — it won't be shown again:</div><div className="code-block">{newToken}</div></div>}
      <div className="panel panel-pad" style={{ marginBottom: 18 }}>
        <div className="field"><label>Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="section-title" style={{ marginTop: 4 }}>Scopes</div>
        <div className="row" style={{ flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          {availableScopes.map((s) => <label key={s} className="mono" style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}><input type="checkbox" checked={selectedScopes.includes(s)} onChange={() => toggle(s)} /> {s}</label>)}
        </div>
        <div className="field"><label>Expires in days (optional)</label><input className="input" value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)} /></div>
        <button className="btn btn-primary" onClick={create}>Create token</button>
      </div>
      {tokens.length === 0 ? <Empty title="No tokens yet" /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Name</th><th>Scopes</th><th>Expires</th><th>Last used</th><th /></tr></thead>
          <tbody>{tokens.map((t) => (
            <tr key={t.id}><td>{t.name}</td><td className="dim mono-cell">{t.scopes.join(", ")}</td><td className="dim mono-cell">{t.expires_at ? t.expires_at.slice(0, 10) : "never"}</td>
              <td className="dim mono-cell">{t.last_used_at ? t.last_used_at.slice(0, 19).replace("T", " ") : "never"}</td><td><button className="btn btn-sm btn-danger" onClick={() => revoke(t)}>Revoke</button></td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}