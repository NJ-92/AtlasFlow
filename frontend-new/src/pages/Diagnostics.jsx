import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, StatusPill } from "../components/ui";

/* Which checks are fatal vs advisory, and what to actually do about each. Surfacing
   this in the UI beats making someone dig through logs to find a missing env var. */
const GUIDANCE = {
  java_found: "spark-submit can't run without Java. Rebuild the backend image.",
  maven_reachable: "Spark packages are fetched from repo1.maven.org. If this is blocked, configure a proxy or rebuild so packages are cached.",
  spark_master_reachable: "The Spark cluster is unreachable. Check `docker compose ps` and restart spark-master.",
  path_jobs_writable: "The backend writes temporary query files to /jobs. Check the bind mount permissions.",
  path_data_writable: "Table data is written to /data. Check the volume mount.",
};

export default function Diagnostics() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  const load = async () => {
    setErr("");
    try {
      setData(await api("/api/diagnostics"));
    } catch (e) {
      setErr(e.message);
    }
  };
  useEffect(() => { load(); }, []);

  const isBool = (v) => typeof v === "boolean";

  return (
    <div className="content-narrow">
      <PageHeader
        title="Diagnostics"
        description="SQL, uploads, ingestion, and pipelines all run through Spark. If one is failing, the cause is usually here."
        actions={<button className="btn" onClick={load}>Re-run checks</button>}
      />

      <Alert>{err}</Alert>

      {!data ? <p className="dim">Running checks…</p> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Check</th><th>Result</th><th>What to do</th></tr></thead>
            <tbody>
              {Object.entries(data).map(([key, value]) => (
                <tr key={key}>
                  <td className="mono-cell">{key}</td>
                  <td>
                    {isBool(value)
                      ? <StatusPill status={value ? "ok" : "failed"} />
                      : <span className="mono-cell">{String(value)}</span>}
                  </td>
                  <td className="dim" style={{ fontSize: 12.5 }}>
                    {isBool(value) && !value ? GUIDANCE[key] || "" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="dim" style={{ fontSize: 12.5, marginTop: 14 }}>
        For the full error behind a failed query, run <code>docker compose logs --tail=200 backend</code>.
        TROUBLESHOOTING.md maps each check to a fix.
      </p>
    </div>
  );
}
