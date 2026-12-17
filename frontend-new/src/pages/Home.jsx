import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { PageHeader, StatusDot, Empty } from "../components/ui";

export default function Home({ user }) {
  const [stats, setStats] = useState({});
  const [cluster, setCluster] = useState(null);
  const [workflows, setWorkflows] = useState([]);

  useEffect(() => {
    // Each of these is independent; a failure in one shouldn't blank the whole page.
    api("/api/tables").then((t) => setStats((s) => ({ ...s, tables: t.length }))).catch(() => {});
    api("/api/workflows").then((w) => { setWorkflows(w); setStats((s) => ({ ...s, workflows: w.length })); }).catch(() => {});
    api("/api/pipelines").then((p) => setStats((s) => ({ ...s, pipelines: p.length }))).catch(() => {});
    api("/api/cluster/status").then(setCluster).catch(() => {});
  }, []);

  return (
    <div className="content-narrow">
      <PageHeader title={`Welcome, ${user?.username}`} description="Your workspace at a glance." />

      <div className="grid-stats">
        <div className="stat"><div className="stat-value">{stats.tables ?? "—"}</div><div className="stat-label">Tables</div></div>
        <div className="stat"><div className="stat-value">{stats.workflows ?? "—"}</div><div className="stat-label">Workflows</div></div>
        <div className="stat"><div className="stat-value">{stats.pipelines ?? "—"}</div><div className="stat-label">Pipelines</div></div>
        <div className="stat">
          <div className="stat-value" style={{ fontSize: 15 }}>
            {cluster?.reachable ? `${cluster.workers_alive ?? cluster.workers?.length ?? 0} workers` : "offline"}
          </div>
          <div className="stat-label">Compute</div>
        </div>
      </div>

      {cluster && !cluster.reachable && (
        <div className="alert alert-error" style={{ marginTop: 16 }}>
          Can't reach the Spark cluster. SQL queries and table uploads won't run until it's back.{" "}
          <Link to="/diagnostics">Run diagnostics</Link> to find out why.
        </div>
      )}

      <div className="section-title">Recent workflows</div>
      {workflows.length === 0 ? (
        <Empty title="No workflows yet">Create one from the Workflows page to schedule recurring work.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Name</th><th>Schedule</th><th>Last run</th><th>Next run</th></tr></thead>
            <tbody>
              {workflows.slice(0, 8).map((w) => (
                <tr key={w.id}>
                  <td><div className="row" style={{ gap: 7 }}><StatusDot status={w.last_run_status} /><Link to="/workflows">{w.name}</Link></div></td>
                  <td className="mono-cell">{w.schedule_cron || "manual"}</td>
                  <td className="dim">{w.last_run_status || "never run"}</td>
                  <td className="mono-cell">{w.next_run_at?.slice(0, 16).replace("T", " ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
