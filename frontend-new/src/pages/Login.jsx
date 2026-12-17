import { useState, useEffect } from "react";
import { api, setSession, API_BASE } from "../lib/api";
import { Alert } from "../components/ui";

export default function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [sso, setSso] = useState({ oidc_enabled: false, saml_enabled: false });

  useEffect(() => {
    api("/api/auth/sso/config").then(setSso).catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const token = params.get("sso_token");
    const ssoError = params.get("sso_error");
    if (token) {
      setSession(token, params.get("username"), params.get("role"));
      window.history.replaceState({}, "", window.location.pathname);
      onLogin();
    } else if (ssoError) {
      setErr("SSO sign-in failed: " + ssoError);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(API_BASE + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.detail || (res.status >= 500 ? `AtlasFlow API unavailable (HTTP ${res.status}) - check the backend container` : "Sign-in failed"));
      }
      const data = await res.json();
      setSession(data.access_token, data.username, data.role);
      onLogin();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand">
          <div className="mark">A</div>
          <div className="name">AtlasFlow</div>
        </div>
        <p className="login-sub">Sign in to your workspace</p>

        {(sso.oidc_enabled || sso.saml_enabled) && (
          <>
            {sso.oidc_enabled && (
              <button type="button" className="btn" style={{ width: "100%", justifyContent: "center", marginBottom: 8 }}
                onClick={() => (window.location.href = API_BASE + "/api/auth/sso/login")}>
                Continue with SSO
              </button>
            )}
            {sso.saml_enabled && (
              <button type="button" className="btn" style={{ width: "100%", justifyContent: "center" }}
                onClick={() => (window.location.href = API_BASE + "/api/auth/saml/login")}>
                Continue with SAML
              </button>
            )}
            <div className="login-divider">or</div>
          </>
        )}

        <div className="field">
          <label htmlFor="username">Username</label>
          <input id="username" className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>

        <Alert>{err}</Alert>

        <button className="btn btn-primary" style={{ width: "100%", justifyContent: "center", marginTop: 6 }} disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>

        <p className="dim" style={{ fontSize: 12, marginTop: 16, marginBottom: 0 }}>
          First run? Sign in as <code>admin</code> with the password from{" "}
          <code>ATLASFLOW_ADMIN_BOOTSTRAP_PASSWORD</code>, then change it right away.
        </p>
      </form>
    </div>
  );
}
