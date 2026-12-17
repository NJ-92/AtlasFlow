const API_BASE = import.meta.env.VITE_API_BASE || "";

export function getToken() {
  return localStorage.getItem("atlasflow_token");
}

export function getSessionUser() {
  try {
    return JSON.parse(localStorage.getItem("atlasflow_user"));
  } catch {
    return null;
  }
}

export function setSession(token, username, role) {
  if (token) {
    localStorage.setItem("atlasflow_token", token);
    localStorage.setItem("atlasflow_user", JSON.stringify({ username, role }));
  } else {
    localStorage.removeItem("atlasflow_token");
    localStorage.removeItem("atlasflow_user");
  }
}

async function handle(res) {
  if (res.status === 401) {
    setSession(null);
    window.location.reload();
    throw new Error("Session expired");
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch {
      /* response wasn't JSON; keep statusText */
    }
    throw new Error(detail);
  }
  return res.json();
}

export async function api(path, opts = {}) {
  const token = getToken();
  return handle(
    await fetch(API_BASE + path, {
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...opts,
    })
  );
}

export async function apiUpload(path, formData) {
  const token = getToken();
  return handle(
    await fetch(API_BASE + path, {
      method: "POST",
      headers: { ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: formData,
    })
  );
}

/** Downloads an authenticated file response and saves it in the browser. */
export async function apiDownload(path, filename) {
  const token = getToken();
  const res = await fetch(API_BASE + path, {
    headers: { ...(token ? { Authorization: "Bearer " + token } : {}) },
  });
  if (!res.ok) await handle(res);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || "download";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Generates a client-side operation id so a long-running call can be cancelled. */
export function newOperationId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function cancelOperation(operationId) {
  return api(`/api/operations/${operationId}/cancel`, { method: "POST" });
}

export { API_BASE };
