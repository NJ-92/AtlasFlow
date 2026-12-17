import { useEffect } from "react";

export function PageHeader({ title, description, actions }) {
  return (
    <>
      <div className="page-head">
        <h1 className="page-title">{title}</h1>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      {description && <p className="page-desc">{description}</p>}
    </>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={active === t.id}
          className={"tab" + (active === t.id ? " active" : "")}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

const STATUS_STYLES = {
  success: "pill-success",
  ok: "pill-success",
  running: "pill-warning",
  pending: "pill-neutral",
  unknown: "pill-neutral",
  skipped: "pill-neutral",
  failed: "pill-danger",
  error: "pill-danger",
  upstream_failed: "pill-danger",
  triggered: "pill-danger",
  budget_exceeded: "pill-warning",
};

export function StatusPill({ status }) {
  const cls = STATUS_STYLES[status] || "pill-neutral";
  return <span className={`pill ${cls}`}>{status}</span>;
}

export function StatusDot({ status }) {
  const map = {
    success: "dot-success",
    ok: "dot-success",
    running: "dot-running",
    failed: "dot-danger",
    error: "dot-danger",
    upstream_failed: "dot-danger",
    budget_exceeded: "dot-warning",
  };
  return <span className={`dot ${map[status] || "dot-neutral"}`} />;
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function Alert({ kind = "error", children }) {
  if (!children) return null;
  return <div className={`alert alert-${kind}`}>{children}</div>;
}

export function Modal({ title, onClose, children, footer, width }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={width ? { width } : undefined} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{title}</h2>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/** Renders {columns, rows} query results, the shape every SQL-backed endpoint returns. */
export function ResultTable({ columns, rows, maxRows = 200 }) {
  if (!columns?.length) return null;
  return (
    <div className="table-wrap table-scroll">
      <table className="table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, maxRows).map((row, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c} className="mono-cell">
                  {row[c] === null || row[c] === undefined ? "—" : String(row[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Horizontal bar chart for a label column + numeric column. Returns null when the
    result shape doesn't suit charting, so callers can drop it in unconditionally. */
export function BarChart({ columns, rows }) {
  const numericCol = columns.find((c) => rows.every((r) => r[c] !== null && !isNaN(parseFloat(r[c]))));
  const labelCol = columns.find((c) => c !== numericCol);
  if (!numericCol || !labelCol || !rows.length || rows.length > 25) return null;

  const values = rows.map((r) => parseFloat(r[numericCol]) || 0);
  const max = Math.max(...values, 1);

  return (
    <div className="panel panel-pad" style={{ marginTop: 14 }}>
      <div className="section-title" style={{ marginTop: 0 }}>
        {numericCol} by {labelCol}
      </div>
      <div className="stack" style={{ gap: 7 }}>
        {rows.map((r, i) => {
          const val = parseFloat(r[numericCol]) || 0;
          return (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "130px 1fr 80px", gap: 10, alignItems: "center" }}>
              <div className="mono" style={{ fontSize: 12, color: "var(--ink-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {String(r[labelCol])}
              </div>
              <div style={{ background: "var(--surface-sunken)", borderRadius: 3, height: 18, overflow: "hidden" }}>
                <div style={{ width: `${(val / max) * 100}%`, height: "100%", background: "var(--primary)", opacity: 0.85 }} />
              </div>
              <div className="mono" style={{ fontSize: 12, textAlign: "right" }}>{val.toLocaleString()}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
