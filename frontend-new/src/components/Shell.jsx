import { NavLink } from "react-router-dom";

/* Navigation grouped the way a data platform is actually used day to day, rather than
   one flat list of every page. */
const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { to: "/", label: "Home", end: true },
      { to: "/notebooks", label: "Notebooks" },
      { to: "/git", label: "Git" },
    ],
  },
  {
    label: "Data",
    items: [
      { to: "/catalog", label: "Catalog" },
      { to: "/volumes", label: "Volumes" },
      { to: "/ingestion", label: "Ingestion" },
      { to: "/lakebase", label: "Lakebase" },
      { to: "/sharing", label: "Delta Sharing" },
    ],
  },
  {
    label: "SQL",
    items: [
      { to: "/sql", label: "SQL editor" },
      { to: "/metrics", label: "Metrics" },
      { to: "/dashboards", label: "Dashboards" },
      { to: "/alerts", label: "Alerts" },
      { to: "/genie", label: "Genie" },
    ],
  },
  {
    label: "Engineering",
    items: [
      { to: "/workflows", label: "Workflows" },
      { to: "/pipelines", label: "Pipelines" },
      { to: "/python", label: "Python" },
    ],
  },
  {
    label: "AI / ML",
    items: [
      { to: "/models", label: "Model serving" },
      { to: "/features", label: "Feature store" },
      { to: "/ai-gateway", label: "AI Gateway" },
      { to: "/playground", label: "Playground" },
    ],
  },
  {
    label: "Admin",
    items: [
      { to: "/compute", label: "Compute" },
      { to: "/policies", label: "Policies" },
      { to: "/secrets", label: "Secrets" },
      { to: "/tokens", label: "Access tokens" },
      { to: "/users", label: "Users", adminOnly: true },
      { to: "/audit", label: "Audit log", adminOnly: true },
      { to: "/billing", label: "Usage & billing" },
      { to: "/diagnostics", label: "Diagnostics" },
      { to: "/license", label: "License" },
    ],
  },
];

export function Rail({ role }) {
  return (
    <nav className="rail" aria-label="Main">
      <div className="rail-brand">
        <div className="mark">A</div>
        <div className="name">AtlasFlow</div>
      </div>
      {NAV_GROUPS.map((group) => {
        const items = group.items.filter((i) => !i.adminOnly || role === "admin");
        if (!items.length) return null;
        return (
          <div className="rail-section" key={group.label}>
            <div className="rail-section-label">{group.label}</div>
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => "rail-item" + (isActive ? " active" : "")}
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );
}

export function TopBar({ crumbs = [], user, onLogout }) {
  return (
    <header className="topbar">
      <div className="breadcrumb">
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: "contents" }}>
            {i > 0 && <span className="sep">/</span>}
            {c.onClick ? (
              <span className="crumb" onClick={c.onClick}>{c.label}</span>
            ) : (
              <span className="crumb current">{c.label}</span>
            )}
          </span>
        ))}
      </div>
      <div className="user-chip">
        <span>{user?.username}</span>
        <span className="role-tag">{user?.role}</span>
        <button className="btn btn-sm" onClick={onLogout}>Sign out</button>
      </div>
    </header>
  );
}
