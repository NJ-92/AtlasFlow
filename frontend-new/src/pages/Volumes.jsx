import { useState, useEffect } from "react";
import { api, apiUpload, apiDownload } from "../lib/api";
import { PageHeader, Alert, Empty, Modal } from "../components/ui";

export default function Volumes({ user }) {
  const [volumes, setVolumes] = useState([]);
  const [selected, setSelected] = useState(null);
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const [showMkdir, setShowMkdir] = useState(false);
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [mkdirName, setMkdirName] = useState("");
  const [uploadFile, setUploadFile] = useState(null);
  const [err, setErr] = useState("");
  const [accessFor, setAccessFor] = useState(null);
  const canEdit = user?.role !== "viewer";
  const canAdmin = user?.role === "admin";

  const loadVolumes = async () => setVolumes(await api("/api/volumes"));
  useEffect(() => { loadVolumes(); }, []);

  const removeVolume = async (v) => {
    if (!confirm(`Delete volume "${v.name}" and everything in it? This can't be undone.`)) return;
    await api(`/api/volumes/${v.id}`, { method: "DELETE" });
    loadVolumes();
  };

  const browse = async (v, p) => {
    setSelected(v); setPath(p);
    try { setEntries(await api(`/api/volumes/${v.id}/browse?path=${encodeURIComponent(p)}`)); } catch (e) { setErr(e.message); setEntries([]); }
  };
  const createVolume = async () => {
    if (!name) return;
    try { await api("/api/volumes", { method: "POST", body: JSON.stringify({ name, visibility }) }); setShowNew(false); setName(""); loadVolumes(); }
    catch (e) { setErr(e.message); }
  };
  const mkdir = async () => {
    if (!mkdirName) return;
    await api(`/api/volumes/${selected.id}/mkdir?path=${encodeURIComponent(path)}&name=${encodeURIComponent(mkdirName)}`, { method: "POST" });
    setShowMkdir(false); setMkdirName(""); browse(selected, path);
  };
  const upload = async () => {
    if (!uploadFile) return;
    const fd = new FormData(); fd.append("file", uploadFile); fd.append("path", path);
    await apiUpload(`/api/volumes/${selected.id}/upload`, fd); setUploadFile(null); browse(selected, path);
  };
  const download = async (e) => {
    const fp = path ? `${path}/${e.name}` : e.name;
    await apiDownload(`/api/volumes/${selected.id}/download?path=${encodeURIComponent(fp)}`, e.name);
  };
  const removeEntry = async (e) => {
    const fp = path ? `${path}/${e.name}` : e.name;
    await api(`/api/volumes/${selected.id}/object?path=${encodeURIComponent(fp)}&is_dir=${e.is_dir}`, { method: "DELETE" }); browse(selected, path);
  };

  if (!selected) {
    return (
      <div>
        <PageHeader title="Volumes" description="Browsable storage for arbitrary files — images, PDFs, model artifacts — as opposed to the Catalog's tabular Delta tables."
          actions={canEdit && <button className="btn btn-primary" onClick={() => setShowNew(true)}>Create volume</button>} />
        <Alert>{err}</Alert>
        {volumes.length === 0 ? <Empty title="No volumes yet">Create one to store files that aren't structured tables.</Empty> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Name</th><th>Visibility</th><th>Description</th><th /></tr></thead>
            <tbody>{volumes.map((v) => (
              <tr key={v.id}>
                <td style={{ cursor: "pointer" }} onClick={() => browse(v, "")}><a>{v.name}</a></td>
                <td className="dim">{v.visibility}</td>
                <td className="dim">{v.description || "—"}</td>
                <td className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                  {canEdit && <button className="btn btn-sm" onClick={() => setAccessFor(v)}>Access</button>}
                  {canAdmin && <button className="btn btn-sm btn-danger" onClick={() => removeVolume(v)}>Delete</button>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {showNew && (
          <Modal title="New volume" onClose={() => setShowNew(false)} footer={<><button className="btn" onClick={() => setShowNew(false)}>Cancel</button><button className="btn btn-primary" onClick={createVolume}>Create</button></>}>
            <div className="field"><label>Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="field"><label>Visibility</label><select className="select" value={visibility} onChange={(e) => setVisibility(e.target.value)}><option value="public">Public</option><option value="restricted">Restricted</option></select></div>
          </Modal>
        )}
        {accessFor && <VolumeAccessModal volume={accessFor} canAdmin={canAdmin} onClose={() => setAccessFor(null)} />}
      </div>
    );
  }

  const crumbs = [selected.name, ...path.split("/").filter(Boolean)];
  return (
    <div>
      <div className="breadcrumb" style={{ marginBottom: 14 }}>
        <span className="crumb" onClick={() => setSelected(null)}>Volumes</span>
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: "contents" }}><span className="sep">/</span>
            <span className={"crumb" + (i === crumbs.length - 1 ? " current" : "")} onClick={() => browse(selected, crumbs.slice(1, i + 1).join("/"))}>{c}</span></span>
        ))}
      </div>
      {canEdit && (
        <div className="row" style={{ marginBottom: 14 }}>
          <button className="btn" onClick={() => setShowMkdir(true)}>New folder</button>
          <input type="file" onChange={(e) => setUploadFile(e.target.files[0])} />
          <button className="btn btn-primary" onClick={upload} disabled={!uploadFile}>Upload</button>
        </div>
      )}
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Name</th><th>Size</th><th>Last modified</th><th /></tr></thead>
        <tbody>{entries.map((e) => (
          <tr key={e.name}>
            <td onClick={() => e.is_dir && browse(selected, path ? `${path}/${e.name}` : e.name)} style={{ cursor: e.is_dir ? "pointer" : "default", color: e.is_dir ? "var(--primary)" : "var(--ink)" }}>{e.is_dir ? "📁" : "📄"} {e.name}</td>
            <td className="dim mono-cell">{e.size != null ? `${(e.size / 1024).toFixed(1)} KB` : "—"}</td>
            <td className="dim mono-cell">{e.last_modified?.slice(0, 19).replace("T", " ") || "—"}</td>
            <td className="row" style={{ gap: 6 }}>{!e.is_dir && <button className="btn btn-sm" onClick={() => download(e)}>Download</button>}{canEdit && <button className="btn btn-sm btn-danger" onClick={() => removeEntry(e)}>Delete</button>}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {entries.length === 0 && <Empty title="Empty">Nothing here yet.</Empty>}
      {showMkdir && (
        <Modal title="New folder" onClose={() => setShowMkdir(false)} footer={<><button className="btn" onClick={() => setShowMkdir(false)}>Cancel</button><button className="btn btn-primary" onClick={mkdir}>Create</button></>}>
          <input className="input" value={mkdirName} onChange={(e) => setMkdirName(e.target.value)} autoFocus />
        </Modal>
      )}
    </div>
  );
}

function VolumeAccessModal({ volume, canAdmin, onClose }) {
  const [visibility, setVisibility] = useState(volume.visibility);
  const [grants, setGrants] = useState([]);
  const [username, setUsername] = useState("");
  const [err, setErr] = useState("");

  const loadGrants = async () => setGrants(await api(`/api/volumes/${volume.id}/grants`));
  useEffect(() => { loadGrants().catch((e) => setErr(e.message)); }, []);

  const changeVisibility = async (v) => {
    try { await api(`/api/volumes/${volume.id}/visibility?visibility=${v}`, { method: "POST" }); setVisibility(v); }
    catch (e) { setErr(e.message); }
  };
  const grant = async () => {
    if (!username) return;
    try { await api(`/api/volumes/${volume.id}/grants`, { method: "POST", body: JSON.stringify({ username }) }); setUsername(""); loadGrants(); }
    catch (e) { setErr(e.message); }
  };
  const revoke = async (grantId) => { await api(`/api/volumes/grants/${grantId}`, { method: "DELETE" }); loadGrants(); };

  return (
    <Modal title={`Access — ${volume.name}`} onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      <div className="field">
        <label>Visibility</label>
        <select className="select" disabled={!canAdmin} value={visibility} onChange={(e) => changeVisibility(e.target.value)}>
          <option value="public">Public — any viewer+ can read</option>
          <option value="restricted">Restricted — owner, admins, and grants only</option>
        </select>
      </div>
      <Alert>{err}</Alert>
      {visibility === "restricted" && (
        <>
          <div className="section-title">Grant access to a user</div>
          <div className="form-row">
            <input className="input" placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
            <button className="btn btn-primary" onClick={grant}>Grant</button>
          </div>
          {grants.length === 0 ? <p className="dim">No individual grants yet.</p> : grants.map((g) => (
            <div key={g.id} className="row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
              <span>{g.username}</span><button className="btn btn-sm btn-danger" onClick={() => revoke(g.id)}>Revoke</button>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}