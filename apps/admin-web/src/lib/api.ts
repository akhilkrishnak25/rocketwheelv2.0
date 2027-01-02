export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
export const API_BASE = `${API_URL}/api`;

const TOKEN_KEY = 'rw_admin_access';
const REFRESH_KEY = 'rw_admin_refresh';

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function getRefreshToken() { return localStorage.getItem(REFRESH_KEY); }
export function setTokens(access: string, refresh: string) {
  localStorage.setItem(TOKEN_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}
export function clearTokens() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  let res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && getRefreshToken() && !path.startsWith('/auth/')) {
    const rRes = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: getRefreshToken() }),
    });
    if (rRes.ok) {
      const rData = await rRes.json();
      setTokens(rData.accessToken, rData.refreshToken);
      res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers: { ...headers, Authorization: `Bearer ${rData.accessToken}` },
      });
    } else {
      clearTokens();
    }
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.error || msg;
    } catch { /* ignore */ }
    throw new Error(msg);
  }

  if (res.headers.get('content-type')?.includes('application/json')) {
    return res.json();
  }
  return res as any;
}

export function resolveAsset(url?: string | null): string {
  if (!url) return '/brand/rocketwheel-logo.jpg';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/brand/')) return url;
  return `${API_URL}${url}`;
}

export function formatINR(val: number | string | null | undefined): string {
  const n = Number(val || 0);
  const hasCents = Math.abs(n - Math.round(n)) > 0.004;
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: hasCents ? 2 : 0, maximumFractionDigits: hasCents ? 2 : 0 })}`;
}
