import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { PageHeader, Alert, Empty, Modal, ResultTable, BarChart } from "../components/ui";

const SUGGESTIONS = ["Which tables have the most rows?", "Show me a summary of what's in the catalog", "Count rows by table"];

export default function Genie({ user }) {
  const [enabled, setEnabled] = useState(null);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(null);

  useEffect(() => { api("/api/genie/config").then((c) => setEnabled(c.enabled)).catch(() => setEnabled(false)); }, []);
  const ask = async (q) => {
    const text = q || question;
    if (!text) return;
    setBusy(true); setResult(null);
    try { setResult(await api("/api/genie/ask", { method: "POST", body: JSON.stringify({ question: text }) })); }
    catch (e) { setResult({ success: false, error: e.message }); } finally { setBusy(false); }
  };

  if (enabled === false) {
    return (
      <div className="content-narrow">
        <PageHeader title="Genie" description="Ask questions about your data in plain English." />
        <Empty title="Not configured">Set <code>ATLASFLOW_ANTHROPIC_API_KEY</code> in your <code>.env</code> and restart. Genie only sees table/column names, not your data — always review the generated SQL.</Empty>
      </div>
    );
  }

  return (
    <div className="content-narrow">
      <PageHeader title="Genie" description="Ask a question, get generated SQL run against your catalog."
        actions={<button className="btn" onClick={async () => setHistory(await api("/api/genie/history"))}>History</button>} />
      <div className="form-row">
        <input className="input" style={{ flex: 1 }} placeholder="Ask about your data…" value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask()} />
        <button className="btn btn-primary" onClick={() => ask()} disabled={busy || user?.role === "viewer"}>{busy ? "Thinking…" : "Ask"}</button>
      </div>
      <div className="row" style={{ flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
        {SUGGESTIONS.map((s) => <button key={s} className="btn btn-sm" onClick={() => { setQuestion(s); ask(s); }}>✨ {s}</button>)}
      </div>
      {result?.sql && (<><div className="section-title">Generated SQL</div><div className="code-block">{result.sql}</div></>)}
      {result && !result.success && <Alert>{result.error}</Alert>}
      {result?.success && (
        <div style={{ marginTop: 12 }}>
          <div className="dim mono" style={{ fontSize: 12, marginBottom: 7 }}>{result.row_count} row(s)</div>
          <ResultTable columns={result.columns} rows={result.rows} maxRows={50} />
          <BarChart columns={result.columns} rows={result.rows} />
        </div>
      )}
      {history && (
        <Modal title="Genie history" onClose={() => setHistory(null)} width={620} footer={<button className="btn" onClick={() => setHistory(null)}>Close</button>}>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Question</th><th>Status</th><th>When</th></tr></thead>
            <tbody>{history.map((h) => (
              <tr key={h.id} style={{ cursor: "pointer" }} onClick={() => { setQuestion(h.question); setHistory(null); }}>
                <td>{h.question}</td><td>{h.success ? <span className="pill pill-success">ok</span> : <span className="pill pill-danger">error</span>}</td>
                <td className="dim mono-cell">{h.created_at.slice(0, 19).replace("T", " ")}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Modal>
      )}
    </div>
  );
}