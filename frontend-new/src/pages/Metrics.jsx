import { useState } from "react";
import { api } from "../lib/api";
import { useLoad, DataTable, FormModal } from "../lib/kit";
import { PageHeader, Alert } from "../components/ui";

export default function Metrics({ user }) {
  const [metrics, reload, err] = useLoad("/api/metrics");
  const [open, setOpen] = useState(false);
  const admin = user?.role === "admin";

  const create = async (v) => {
    await api("/api/metrics", { method: "POST", body: JSON.stringify(v) });
    setOpen(false);
    reload();
  };
  const remove = async (m) => {
    if (!confirm(`Delete metric "${m.name}"? Any query still using {{metric:${m.name}}} will start failing.`)) return;
    await api(`/api/metrics/${m.id}`, { method: "DELETE" });
    reload();
  };

  return (
    <div className="content-narrow">
      <PageHeader
        title="Metrics"
        description={<>Define a business calculation once, reuse it everywhere with <code>{"{{metric:name}}"}</code> — in the SQL editor, dashboards, Genie, alerts, and pipelines. Centralizes the expression text; doesn't enforce which table it's queried against.</>}
        actions={admin && <button className="btn btn-primary" onClick={() => setOpen(true)}>New metric</button>}
      />
      <Alert>{err}</Alert>
      <DataTable
        rows={metrics}
        empty="No metrics defined yet"
        cols={[
          { h: "Name", v: (m) => <code>{`{{metric:${m.name}}}`}</code> },
          { h: "Expression", cls: "mono-cell", v: (m) => m.sql_expression },
          { h: "Base table", cls: "dim", v: (m) => m.base_table_name || "—" },
          { h: "Description", cls: "dim", v: (m) => m.description || "—" },
          { h: "", v: (m) => admin && <button className="btn btn-sm btn-danger" onClick={() => remove(m)}>Delete</button> },
        ]}
      />
      {open && (
        <FormModal
          title="New metric"
          onClose={() => setOpen(false)}
          onSubmit={create}
          fields={[
            { k: "name", label: "Name", ph: "revenue" },
            { k: "sql_expression", label: "SQL expression", ph: "SUM(amount)", help: "The aggregate expression this expands to wherever {{metric:name}} appears." },
            { k: "base_table_name", label: "Base table (documentation only, optional)", ph: "orders" },
            { k: "description", label: "Description (optional)", type: "textarea", h: 70 },
          ]}
        />
      )}
    </div>
  );
}
