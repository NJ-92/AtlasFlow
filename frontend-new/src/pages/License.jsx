import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/kit";
import { PageHeader, Alert } from "../components/ui";

const STATUS_TEXT = {
  none: "No license installed",
  active: "Active",
  grace: "Expired, in grace period",
  expired: "Expired",
  invalid: "Invalid key",
};

export default function License({ user }) {
  const [lic, reload, loadErr] = useLoad("/api/license");
  const [key, setKey] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const isAdmin = user?.role === "admin";

  const install = async () => {
    setBusy(true); setErr("");
    try { await api("/api/license", { method: "POST", body: JSON.stringify({ key }) }); setKey(""); reload(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const remove = async () => {
    try { await api("/api/license", { method: "DELETE" }); reload(); } catch (e) { setErr(e.message); }
  };

  if (!lic) return <div className="content-narrow"><PageHeader title="License" /><Alert>{loadErr}</Alert></div>;
  const business = lic.edition !== "community";
  return (
    <div className="content-narrow">
      <PageHeader title="License"
        description="Community edition is free and open source (Apache-2.0). Business features unlock with a license key and work offline." />
      {lic.warnings?.map((w) => <Alert key={w}>{w}</Alert>)}
      <div className="table-wrap" style={{ marginBottom: 20 }}><table className="table"><tbody>
        <tr><th style={{ width: 180 }}>Edition</th><td style={{ textTransform: "capitalize" }}>{lic.edition}</td></tr>
        <tr><th>Status</th><td>{STATUS_TEXT[lic.status] || lic.status}</td></tr>
        {lic.customer && <tr><th>Licensed to</th><td>{lic.customer}</td></tr>}
        {lic.expires && <tr><th>Expires</th><td className="mono">{lic.expires}</td></tr>}
        <tr><th>Active users</th><td>{lic.active_users}{lic.seats ? ` of ${lic.seats} seats` : ""}</td></tr>
      </tbody></table></div>

      <h3 style={{ margin: "8px 0" }}>Business features</h3>
      <div className="table-wrap" style={{ marginBottom: 20 }}><table className="table"><tbody>
        {Object.entries(lic.available_features || {}).map(([k, label]) => (
          <tr key={k}><td>{label}</td><td style={{ width: 120 }} className={lic.features.includes(k) ? "" : "dim"}>
            {lic.features.includes(k) ? "Enabled" : "Not licensed"}</td></tr>))}
      </tbody></table></div>

      {isAdmin && (
        <div>
          <div className="field"><label>{business ? "Replace license key" : "Add license key"}</label>
            <textarea className="textarea mono" style={{ minHeight: 90 }} value={key} placeholder="Paste the key from your AtlasFlow order email"
              onChange={(e) => setKey(e.target.value)} /></div>
          <Alert>{err}</Alert>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary" onClick={install} disabled={busy || !key.trim()}>{busy ? "Checking…" : "Install key"}</button>
            {business && <button className="btn btn-danger" onClick={remove}>Remove license</button>}
          </div>
        </div>
      )}
    </div>
  );
}
