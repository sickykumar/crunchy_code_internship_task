// Access token lives in memory only (never localStorage) to prevent XSS token theft.
let accessToken = null;

export function setAccessToken(token) {
  accessToken = token ?? null;
}

export async function apiRequest(path, options = {}, retry = true) {
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(options.headers ?? {}),
  };

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retry && !path.startsWith('/api/v1/auth/')) {
    const refreshed = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshed.ok) {
      const json = await refreshed.json();
      setAccessToken(json.data.accessToken);
      return apiRequest(path, options, false);
    }
    setAccessToken(null);
  }

  if (res.status === 204) {
    return null;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.code = data?.error?.code;
    err.status = res.status;
    throw err;
  }

  return data;
}
