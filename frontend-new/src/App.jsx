import { useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { getToken, getSessionUser, setSession } from "./lib/api";
import { Rail, TopBar } from "./components/Shell";
import Login from "./pages/Login";
import Home from "./pages/Home";
import SqlEditor from "./pages/SqlEditor";
import Metrics from "./pages/Metrics";
import Catalog from "./pages/Catalog";
import Diagnostics from "./pages/Diagnostics";
import License from "./pages/License";
import Workflows from "./pages/Workflows";
import Volumes from "./pages/Volumes";
import Dashboards from "./pages/Dashboards";
import Alerts from "./pages/Alerts";
import Genie from "./pages/Genie";
import Secrets from "./pages/Secrets";
import Ingestion from "./pages/Ingestion";
import Pipelines from "./pages/Pipelines";
import { Users, Audit, Tokens } from "./pages/Admin";
import { PythonPage, Notebooks, Compute } from "./pages/Ops";
import { Lakebase, Sharing } from "./pages/DataOps";
import { Models, Features, AIGateway, Playground } from "./pages/MLPages";
import { Git, Policies, Billing } from "./pages/Governance";

export default function App() {
  const [authed, setAuthed] = useState(!!getToken());
  const [user, setUser] = useState(getSessionUser());
  if (!authed) return <Login onLogin={() => { setUser(getSessionUser()); setAuthed(true); }} />;
  const logout = () => { setSession(null); setAuthed(false); };
  const routes = [
    ["/", <Home user={user} />], ["/sql", <SqlEditor user={user} />], ["/metrics", <Metrics user={user} />], ["/catalog", <Catalog user={user} />], ["/volumes", <Volumes user={user} />],
    ["/ingestion", <Ingestion user={user} />], ["/lakebase", <Lakebase user={user} />], ["/sharing", <Sharing user={user} />], ["/dashboards", <Dashboards user={user} />],
    ["/alerts", <Alerts user={user} />], ["/genie", <Genie user={user} />], ["/workflows", <Workflows user={user} />], ["/pipelines", <Pipelines user={user} />],
    ["/python", <PythonPage user={user} />], ["/notebooks", <Notebooks user={user} />], ["/git", <Git user={user} />], ["/models", <Models user={user} />],
    ["/features", <Features />], ["/ai-gateway", <AIGateway user={user} />], ["/playground", <Playground user={user} />], ["/compute", <Compute />],
    ["/policies", <Policies user={user} />], ["/secrets", <Secrets user={user} />], ["/tokens", <Tokens />], ["/users", <Users />], ["/audit", <Audit />],
    ["/billing", <Billing user={user} />], ["/diagnostics", <Diagnostics />], ["/license", <License user={user} />],
  ];
  return (
    <BrowserRouter>
      <div className="shell">
        <Rail role={user?.role} />
        <div className="main">
          <TopBar crumbs={[{ label: "AtlasFlow" }]} user={user} onLogout={logout} />
          <div className="content"><Routes>{routes.map(([p, el]) => <Route key={p} path={p} element={el} />)}</Routes></div>
        </div>
      </div>
    </BrowserRouter>
  );
}