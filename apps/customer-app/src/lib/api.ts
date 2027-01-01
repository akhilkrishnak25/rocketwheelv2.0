export function createApi(prefix: string) {
  const API_URL = (import.meta as any).env?.VITE_API_URL || 'http://localhost:4000';
  const API_BASE = `${API_URL}/api`;
  const ACCESS = `rw_${prefix}_access`;
  const REFRESH = `rw_${prefix}_refresh`;

  const getToken = () => localStorage.getItem(ACCESS);
  const getRefresh = () => localStorage.getItem(REFRESH);
  const setTokens = (a: string, r: string) => {
    localStorage.setItem(ACCESS, a);
    localStorage.setItem(REFRESH, r);
  };
  const clearTokens = () => {
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
  };

  async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
    const token = getToken();
    const isForm = options.body instanceof FormData;
    const headers: Record<string, string> = {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((options.headers as Record<string, string>) || {}),
    };
    let res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    if (res.status === 401 && getRefresh() && !path.startsWith('/auth/')) {
      const rr = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: getRefresh() }),
      });
      if (rr.ok) {
        const rd = await rr.json();
        setTokens(rd.accessToken, rd.refreshToken);
        res = await fetch(`${API_BASE}${path}`, {
          ...options,
          headers: { ...headers, Authorization: `Bearer ${rd.accessToken}` },
        });
      } else {
        clearTokens();
      }
    }
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try { const e = await res.json(); msg = e.error || msg; } catch { /* ignore */ }
      throw new Error(msg);
    }
    return res.headers.get('content-type')?.includes('application/json') ? res.json() : (res as any);
  }

  const resolveAsset = (url?: string | null) => {
    if (!url) return '/brand/rocketwheel-logo.jpg';
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/brand/')) return url;
    return `${API_URL}${url}`;
  };

  const formatINR = (val: number | string | null | undefined) => {
    const n = Number(val || 0);
    const hasCents = Math.abs(n - Math.round(n)) > 0.004;
    return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: hasCents ? 2 : 0, maximumFractionDigits: hasCents ? 2 : 0 })}`;
  };

  return { API_URL, API_BASE, getToken, setTokens, clearTokens, api: request, resolveAsset, formatINR };
}
